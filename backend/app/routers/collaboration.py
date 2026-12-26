import logging
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from starlette.background import BackgroundTask
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies.auth import get_current_user, require_project_access
from ..models.announcement import Announcement
from ..models.file import File as ProjectFile
from ..models.message import Message
from ..models.note import Note
from ..models.notification import Notification
from ..models.project import Project
from ..models.project_activity import ProjectActivity
from ..models.project_member import ProjectMember
from ..models.project_invitation import ProjectInvitation
from ..models.user import User
from ..schemas.collaboration import (
    AnnouncementCreate,
    AnnouncementResponse,
    AnnouncementUpdate,
    MessageCreate,
    MessageResponse,
    NoteCreate,
    NoteResponse,
    NoteUpdate,
    ProjectMemberCreate,
    ProjectMemberResponse,
    ProjectMemberUpdate,
    ProjectInvitationCreate,
    ProjectInvitationResponse,
)
from ..schemas.user import UserResponse
from ..schemas.timestamps import serialize_utc
from ..services.notifications import create_notification, notify_project_members
from ..services.activity import record_activity
from ..storage import FileTooLargeError, file_storage

router = APIRouter(tags=["collaboration"])
MAX_UPLOAD_BYTES = 25 * 1024 * 1024
logger = logging.getLogger(__name__)
ALLOWED_FILE_EXTENSIONS = {
    ".7z", ".csv", ".doc", ".docx", ".gif", ".jpeg", ".jpg", ".md",
    ".mov", ".mp3", ".mp4", ".pdf", ".png", ".ppt", ".pptx", ".rar",
    ".txt", ".wav", ".webp", ".xls", ".xlsx", ".zip",
}


def _resource_or_404(model, resource_id: int, label: str, database: Session):
    resource = database.get(model, resource_id)
    if resource is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{label} not found")
    return resource


def _require_owner_or_author(project_id: int, author_id: int, user: User, database: Session):
    project = require_project_access(project_id, user, database, write=True)
    if project.owner_id != user.id and author_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Resource owner permission required")


def _file_response(project_file: ProjectFile):
    return {
        "id": project_file.id,
        "project_id": project_file.project_id,
        "user_id": project_file.user_id,
        "filename": project_file.filename,
        "file_url": f"/api/files/{project_file.id}/download",
        "uploaded_at": serialize_utc(project_file.uploaded_at),
        "size_bytes": project_file.size_bytes,
        "uploader_name": project_file.user.name,
    }


@router.get("/api/projects/{project_id}/messages", response_model=list[MessageResponse])
def list_messages(
    project_id: int,
    after_id: int = Query(default=0, ge=0),
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_access(project_id, current_user, database)
    return (
        database.query(Message)
        .filter(Message.project_id == project_id, Message.id > after_id)
        .order_by(Message.id)
        .all()
    )


@router.post(
    "/api/projects/{project_id}/messages",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_message(
    project_id: int,
    message_data: MessageCreate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if message_data.project_id != project_id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Project ID mismatch")
    project = require_project_access(project_id, current_user, database, write=True)
    message = Message(project_id=project_id, user_id=current_user.id, content=message_data.content)
    database.add(message)
    database.flush()
    if "@" in message.content:
        members = database.query(User).join(ProjectMember, ProjectMember.user_id == User.id).filter(
            ProjectMember.project_id == project_id
        ).all()
        for recipient in {user.id: user for user in [project.owner, *members]}.values():
            if recipient.id != current_user.id and f"@{recipient.email.lower()}" in message.content.lower().split():
                create_notification(
                    database, user_id=recipient.id, project_id=project_id, kind="mention",
                    title="You were mentioned", message=f"{current_user.name} mentioned you in {project.name}",
                    dedupe_key=f"mention:{message.id}", related_id=message.id,
                    link=f"/projects/{project_id}?section=discussion",
                )
    record_activity(
        database,
        project_id=project.id,
        actor=current_user,
        event_type="message_sent",
        description="sent a chat message",
        dedupe_key=f"message:{message.id}",
        related_type="message",
        related_id=message.id,
    )
    database.commit()
    database.refresh(message)
    return message


@router.get("/api/projects/{project_id}/notes", response_model=list[NoteResponse])
def list_notes(
    project_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_access(project_id, current_user, database)
    return database.query(Note).filter(Note.project_id == project_id).order_by(Note.id).all()


@router.post(
    "/api/projects/{project_id}/notes",
    response_model=NoteResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_note(
    project_id: int,
    note_data: NoteCreate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if note_data.project_id != project_id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Project ID mismatch")
    require_project_access(project_id, current_user, database, write=True)
    note = Note(
        project_id=project_id,
        user_id=current_user.id,
        title=note_data.title,
        content=note_data.content,
    )
    database.add(note)
    database.flush()
    record_activity(
        database,
        project_id=project_id,
        actor=current_user,
        event_type="note_created",
        description=f"created note '{note.title}'",
        dedupe_key=f"note:{note.id}:created",
        related_type="note",
        related_id=note.id,
    )
    database.commit()
    database.refresh(note)
    return note


@router.put("/api/notes/{note_id}", response_model=NoteResponse)
def update_note(
    note_id: int,
    note_data: NoteUpdate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    note = _resource_or_404(Note, note_id, "Note", database)
    _require_owner_or_author(note.project_id, note.user_id, current_user, database)
    updates = note_data.model_dump(exclude_unset=True)
    changed_fields = {field: value for field, value in updates.items() if getattr(note, field) != value}
    for field, value in changed_fields.items():
        setattr(note, field, value)
    if changed_fields:
        database.flush()
        record_activity(
            database,
            project_id=note.project_id,
            actor=current_user,
            event_type="note_updated",
            description=f"edited note '{note.title}'",
            dedupe_key=f"note:{note.id}:updated:{note.updated_at.isoformat()}",
            related_type="note",
            related_id=note.id,
        )
    database.commit()
    database.refresh(note)
    return note


@router.delete("/api/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(
    note_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    note = _resource_or_404(Note, note_id, "Note", database)
    _require_owner_or_author(note.project_id, note.user_id, current_user, database)
    database.delete(note)
    database.commit()


@router.get("/api/projects/{project_id}/announcements", response_model=list[AnnouncementResponse])
def list_announcements(
    project_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_access(project_id, current_user, database)
    return (
        database.query(Announcement)
        .filter(Announcement.project_id == project_id)
        .order_by(Announcement.id)
        .all()
    )


@router.post(
    "/api/projects/{project_id}/announcements",
    response_model=AnnouncementResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_announcement(
    project_id: int,
    announcement_data: AnnouncementCreate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if announcement_data.project_id != project_id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Project ID mismatch")
    project = require_project_access(project_id, current_user, database, write=True)
    announcement = Announcement(
        project_id=project_id,
        user_id=current_user.id,
        title=announcement_data.title,
        content=announcement_data.content,
    )
    database.add(announcement)
    database.flush()
    record_activity(
        database,
        project_id=project.id,
        actor=current_user,
        event_type="announcement_created",
        description=f"posted announcement '{announcement.title}'",
        dedupe_key=f"announcement:{announcement.id}:created",
        related_type="announcement",
        related_id=announcement.id,
    )
    notify_project_members(
        database,
        project,
        actor_id=current_user.id,
        kind="new_announcement",
        title=f"New announcement in {project.name}",
        message=announcement.title,
        dedupe_key=f"announcement:{announcement.id}",
        related_id=announcement.id,
        link=f"/projects/{project.id}?section=announcements",
    )
    database.commit()
    database.refresh(announcement)
    return announcement


@router.put("/api/announcements/{announcement_id}", response_model=AnnouncementResponse)
def update_announcement(
    announcement_id: int,
    announcement_data: AnnouncementUpdate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    announcement = _resource_or_404(Announcement, announcement_id, "Announcement", database)
    _require_owner_or_author(
        announcement.project_id,
        announcement.user_id,
        current_user,
        database,
    )
    updates = announcement_data.model_dump(exclude_unset=True)
    changed_fields = {
        field: value
        for field, value in updates.items()
        if getattr(announcement, field) != value
    }
    for field, value in changed_fields.items():
        setattr(announcement, field, value)
    if changed_fields:
        database.flush()
        project = database.get(Project, announcement.project_id)
        dedupe_key = f"announcement:{announcement.id}:updated:{announcement.updated_at.isoformat()}"
        record_activity(
            database,
            project_id=project.id,
            actor=current_user,
            event_type="announcement_updated",
            description=f"edited announcement '{announcement.title}'",
            dedupe_key=dedupe_key,
            related_type="announcement",
            related_id=announcement.id,
        )
        notify_project_members(
            database,
            project,
            actor_id=current_user.id,
            kind="announcement_updated",
            title=f"Announcement updated in {project.name}",
            message=f"{current_user.name} edited '{announcement.title}'.",
            dedupe_key=dedupe_key,
            related_id=announcement.id,
            link=f"/projects/{project.id}?section=announcements",
        )
    database.commit()
    database.refresh(announcement)
    return announcement


@router.delete("/api/announcements/{announcement_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_announcement(
    announcement_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    announcement = _resource_or_404(Announcement, announcement_id, "Announcement", database)
    _require_owner_or_author(
        announcement.project_id,
        announcement.user_id,
        current_user,
        database,
    )
    database.delete(announcement)
    database.commit()


@router.get("/api/projects/{project_id}/members", response_model=list[ProjectMemberResponse])
def list_members(
    project_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_access(project_id, current_user, database)
    return (
        database.query(ProjectMember)
        .filter(ProjectMember.project_id == project_id)
        .order_by(ProjectMember.id)
        .all()
    )


@router.post(
    "/api/projects/{project_id}/members",
    response_model=ProjectMemberResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_member(
    project_id: int,
    member_data: ProjectMemberCreate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_access(project_id, current_user, database, owner_only=True)
    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail="Direct member creation is disabled; send an email invitation instead",
    )


@router.get("/api/projects/{project_id}/users", response_model=list[UserResponse])
def search_project_invitees(
    project_id: int,
    email: str = Query(min_length=3, max_length=255),
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_access(project_id, current_user, database, owner_only=True)
    normalized = email.strip().lower()
    members = database.query(ProjectMember.user_id).filter(ProjectMember.project_id == project_id)
    existing_ids = {row[0] for row in members.all()}
    project = database.get(Project, project_id)
    existing_ids.add(project.owner_id)
    search_prefix = normalized.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return (
        database.query(User)
        .filter(func.lower(User.email).like(f"{search_prefix}%", escape="\\"), User.id.notin_(existing_ids))
        .order_by(User.email)
        .limit(10)
        .all()
    )


@router.post(
    "/api/projects/{project_id}/invitations",
    response_model=ProjectInvitationResponse,
    status_code=status.HTTP_201_CREATED,
)
def invite_project_user(
    project_id: int,
    invitation_data: ProjectInvitationCreate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = require_project_access(project_id, current_user, database, owner_only=True)
    invitee = database.query(User).filter(func.lower(User.email) == invitation_data.email).first()
    if invitee is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No registered user found with that email")
    if invitee.id == project.owner_id:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Project owner is already a member")
    membership = database.query(ProjectMember).filter_by(project_id=project_id, user_id=invitee.id).first()
    if membership is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User is already a project member")

    invitation = database.query(ProjectInvitation).filter_by(project_id=project_id, user_id=invitee.id).first()
    if invitation is not None and invitation.status == "pending":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A project invitation is already pending")

    if invitation is not None:
        invitation.invited_by_id = current_user.id
        invitation.role = invitation_data.role
        invitation.status = "pending"
        invitation.responded_at = None
        invitation.created_at = datetime.now(timezone.utc).replace(tzinfo=None)
    else:
        invitation = ProjectInvitation(
            project_id=project_id,
            user_id=invitee.id,
            invited_by_id=current_user.id,
            role=invitation_data.role,
        )
        database.add(invitation)
    try:
        database.flush()
        create_notification(
            database,
            user_id=invitee.id,
            kind="project_invitation",
            title="Project invitation",
            message=f"{current_user.name} invited you to {project.name} as a {invitation.role}.",
            dedupe_key=f"invitation:{invitation.id}:{invitation.created_at.isoformat()}:sent",
            project_id=project.id,
            related_id=invitation.id,
            link="/notifications",
        )
        record_activity(
            database,
            project_id=project.id,
            actor=current_user,
            event_type="member_invited",
            description=f"invited {invitee.name} as a {invitation.role}",
            dedupe_key=f"invitation:{invitation.id}:sent:{invitation.created_at.isoformat()}",
            related_type="invitation",
            related_id=invitation.id,
        )
        database.commit()
    except IntegrityError:
        database.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A project invitation already exists")
    database.refresh(invitation)
    return invitation


@router.get(
    "/api/projects/{project_id}/invitations",
    response_model=list[ProjectInvitationResponse],
)
def list_project_invitations(
    project_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_access(project_id, current_user, database, owner_only=True)
    return (
        database.query(ProjectInvitation)
        .filter_by(project_id=project_id, status="pending")
        .order_by(ProjectInvitation.created_at.desc())
        .all()
    )


@router.get("/api/invitations", response_model=list[ProjectInvitationResponse])
def list_my_invitations(
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        database.query(ProjectInvitation)
        .filter_by(user_id=current_user.id, status="pending")
        .order_by(ProjectInvitation.created_at.desc())
        .all()
    )


@router.post("/api/invitations/{invitation_id}/accept", response_model=ProjectMemberResponse)
def accept_invitation(
    invitation_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    invitation = _resource_or_404(ProjectInvitation, invitation_id, "Invitation", database)
    if invitation.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invitation belongs to another user")
    if invitation.status != "pending":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Invitation is no longer pending")
    existing_member = database.query(ProjectMember).filter_by(
        project_id=invitation.project_id,
        user_id=current_user.id,
    ).first()
    if existing_member is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="You are already a project member")

    member = ProjectMember(
        project_id=invitation.project_id,
        user_id=current_user.id,
        role=invitation.role,
    )
    invitation.status = "accepted"
    invitation.responded_at = datetime.now(timezone.utc).replace(tzinfo=None)
    database.add(member)
    try:
        database.flush()
        record_activity(
            database,
            project_id=invitation.project_id,
            actor=current_user,
            event_type="member_joined",
            description=f"joined the project as a {member.role}",
            dedupe_key=f"invitation:{invitation.id}:accepted:{invitation.responded_at.isoformat()}",
            related_type="member",
            related_id=member.id,
        )
        database.query(Notification).filter(
            Notification.user_id == current_user.id,
            Notification.kind == "project_invitation",
            Notification.related_id == invitation.id,
            Notification.is_read.is_(False),
        ).update(
            {Notification.is_read: True, Notification.read_at: datetime.now(timezone.utc).replace(tzinfo=None)},
            synchronize_session=False,
        )
        create_notification(
            database,
            user_id=invitation.invited_by_id,
            kind="invitation_accepted",
            title="Project invitation accepted",
            message=f"{current_user.name} joined {invitation.project.name}.",
            dedupe_key=f"invitation:{invitation.id}:{invitation.created_at.isoformat()}:accepted",
            project_id=invitation.project_id,
            related_id=invitation.id,
            link=f"/projects/{invitation.project_id}?section=members",
        )
        database.commit()
    except IntegrityError:
        database.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="You are already a project member")
    database.refresh(member)
    return member


@router.post("/api/invitations/{invitation_id}/reject", response_model=ProjectInvitationResponse)
def reject_invitation(
    invitation_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    invitation = _resource_or_404(ProjectInvitation, invitation_id, "Invitation", database)
    if invitation.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invitation belongs to another user")
    if invitation.status != "pending":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Invitation is no longer pending")
    invitation.status = "rejected"
    invitation.responded_at = datetime.now(timezone.utc).replace(tzinfo=None)
    record_activity(
        database,
        project_id=invitation.project_id,
        actor=current_user,
        event_type="invitation_rejected",
        description="declined a project invitation",
        dedupe_key=f"invitation:{invitation.id}:rejected:{invitation.responded_at.isoformat()}",
        related_type="invitation",
        related_id=invitation.id,
    )
    database.query(Notification).filter(
        Notification.user_id == current_user.id,
        Notification.kind == "project_invitation",
        Notification.related_id == invitation.id,
        Notification.is_read.is_(False),
    ).update(
        {Notification.is_read: True, Notification.read_at: datetime.now(timezone.utc).replace(tzinfo=None)},
        synchronize_session=False,
    )
    create_notification(
        database,
        user_id=invitation.invited_by_id,
        kind="invitation_rejected",
        title="Project invitation declined",
        message=f"{current_user.name} declined the invitation to {invitation.project.name}.",
        dedupe_key=f"invitation:{invitation.id}:{invitation.created_at.isoformat()}:rejected",
        project_id=invitation.project_id,
        related_id=invitation.id,
        link=f"/projects/{invitation.project_id}?section=members",
    )
    database.commit()
    database.refresh(invitation)
    return invitation


@router.put("/api/members/{member_id}", response_model=ProjectMemberResponse)
def update_member(
    member_id: int,
    member_data: ProjectMemberUpdate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    member = _resource_or_404(ProjectMember, member_id, "Member", database)
    project = require_project_access(member.project_id, current_user, database, owner_only=True)
    previous_role = member.role
    member.role = member_data.role
    if member.role != previous_role:
        database.flush()
        dedupe_key = f"member:{member.id}:role:{member.role}:{member.updated_at.isoformat()}"
        record_activity(
            database,
            project_id=project.id,
            actor=current_user,
            event_type="member_role_changed",
            description=f"changed {member.user.name}'s role from {previous_role} to {member.role}",
            dedupe_key=dedupe_key,
            related_type="member",
            related_id=member.id,
        )
        create_notification(
            database,
            user_id=member.user_id,
            kind="member_role_changed",
            title=f"Your role changed in {project.name}",
            message=f"{current_user.name} changed your project role from {previous_role} to {member.role}.",
            dedupe_key=dedupe_key,
            project_id=project.id,
            related_id=member.id,
            link=f"/projects/{project.id}?section=members",
        )
    database.commit()
    database.refresh(member)
    return member


@router.delete("/api/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(
    member_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    member = _resource_or_404(ProjectMember, member_id, "Member", database)
    project = require_project_access(member.project_id, current_user, database, owner_only=True)
    record_activity(
        database,
        project_id=project.id,
        actor=current_user,
        event_type="member_removed",
        description=f"removed {member.user.name} from the project",
        dedupe_key=f"member:{member.id}:removed",
        related_type="member",
        related_id=member.id,
    )
    create_notification(
        database,
        user_id=member.user_id,
        kind="member_removed",
        title=f"You were removed from {project.name}",
        message=f"{current_user.name} removed you from the project.",
        dedupe_key=f"member:{member.id}:removed",
        project_id=project.id,
        related_id=member.id,
        link=f"/projects/{project.id}",
    )
    database.delete(member)
    database.commit()


@router.get("/api/projects/{project_id}/files")
def list_files(
    project_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_access(project_id, current_user, database)
    files = (
        database.query(ProjectFile)
        .filter(ProjectFile.project_id == project_id)
        .order_by(ProjectFile.id)
        .all()
    )
    return [_file_response(project_file) for project_file in files]


@router.post("/api/projects/{project_id}/files", status_code=status.HTTP_201_CREATED)
def upload_file(
    project_id: int,
    file: UploadFile = File(...),
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = require_project_access(project_id, current_user, database, write=True)
    safe_name = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1]
    if (
        not safe_name
        or safe_name in {".", ".."}
        or any(ord(character) < 32 or ord(character) == 127 for character in safe_name)
        or len(safe_name) > 255
    ):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid file name")
    extension = Path(safe_name).suffix.lower()
    if extension not in ALLOWED_FILE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="This file type is not supported",
        )
    try:
        storage_key, size = file_storage.store(file.file, safe_name, MAX_UPLOAD_BYTES)
    except FileTooLargeError:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="File exceeds the 25 MB upload limit",
        )
    except OSError:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not store uploaded file",
        )

    project_file = ProjectFile(
        project_id=project_id,
        user_id=current_user.id,
        filename=safe_name,
        file_url=f"/uploads/{storage_key}",
        storage_key=storage_key,
        size_bytes=size,
    )
    database.add(project_file)
    try:
        database.flush()
        record_activity(
            database,
            project_id=project.id,
            actor=current_user,
            event_type="file_uploaded",
            description=f"uploaded file '{project_file.filename}'",
            dedupe_key=f"file:{project_file.id}:uploaded",
            related_type="file",
            related_id=project_file.id,
        )
        database.commit()
    except SQLAlchemyError:
        database.rollback()
        try:
            file_storage.delete(storage_key)
        except OSError:
            logger.exception("Could not remove an orphaned uploaded file")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not save uploaded file metadata",
        )
    database.refresh(project_file)
    return _file_response(project_file)


@router.get("/api/files/{file_id}/download")
def download_file(
    file_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project_file = _resource_or_404(ProjectFile, file_id, "File", database)
    require_project_access(project_file.project_id, current_user, database)
    storage_key = project_file.storage_key or Path(project_file.file_url).name
    try:
        stream = file_storage.open(storage_key)
    except FileNotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File content not found")
    except (OSError, ValueError):
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Could not read stored file")
    headers = {
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(project_file.filename)}",
    }
    if project_file.size_bytes is not None:
        headers["Content-Length"] = str(project_file.size_bytes)
    return StreamingResponse(
        iter(lambda: stream.read(64 * 1024), b""),
        media_type="application/octet-stream",
        headers=headers,
        background=BackgroundTask(stream.close),
    )


@router.delete("/api/files/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_file(
    file_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project_file = _resource_or_404(ProjectFile, file_id, "File", database)
    _require_owner_or_author(
        project_file.project_id,
        project_file.user_id,
        current_user,
        database,
    )
    storage_key = project_file.storage_key or Path(project_file.file_url).name
    try:
        staged_key = file_storage.stage_delete(storage_key)
    except (OSError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not remove stored file",
        )
    database.delete(project_file)
    try:
        database.commit()
    except SQLAlchemyError:
        database.rollback()
        if staged_key:
            try:
                file_storage.restore(staged_key, storage_key)
            except OSError:
                logger.exception("Could not restore a staged file after database failure")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not remove file metadata",
        )
    if staged_key:
        try:
            file_storage.finalize_delete(staged_key)
        except OSError:
            logger.exception("Could not purge a staged deleted file")
