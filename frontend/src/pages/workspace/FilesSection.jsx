import { useEffect, useState } from 'react'
import { downloadFile, deleteFile, getFiles, uploadFile } from '../../utils/api.js'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import { EmptyState, ErrorState, SkeletonCards } from '../../components/PageStates.jsx'
import { useToast } from '../../components/ToastContext.js'
import { formatLocalDateTime } from '../../utils/datetime.js'

function FileCard({ file, onRemove, canRemove, onDownload, isDownloading }) {
  const getFileIcon = (type) => {
    const iconMap = {
      pdf: '📄',
      doc: '📋',
      docx: '📋',
      txt: '📝',
      xls: '📊',
      xlsx: '📊',
      ppt: '🎯',
      pptx: '🎯',
      jpg: '🖼️',
      jpeg: '🖼️',
      png: '🖼️',
      gif: '🖼️',
      zip: '📦',
      rar: '📦',
      mp4: '🎬',
      mp3: '🎵',
      default: '📎',
    }
    return iconMap[type] || iconMap.default
  }

  const formatFileSize = (bytes) => {
    if (!Number.isFinite(bytes)) return 'Unavailable'
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i]
  }

  const formatDate = (dateString) => {
    return formatLocalDateTime(dateString, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  return (
    <div className="file-card">
      <div className="file-icon">{getFileIcon((file.type || '').toLowerCase())}</div>

      <div className="file-info">
        <h4 className="file-name">{file.name}</h4>
        <div className="file-meta">
          <span className="file-type">{(file.type || 'File').toUpperCase()}</span>
          <span className="file-size">{formatFileSize(file.size)}</span>
        </div>
        <span className="file-date">{formatDate(file.uploadedAt)}</span>
        <span className="file-uploader">Uploaded by {file.uploaderName || 'Unknown user'}</span>
      </div>

      <div className="file-actions">
        <button
          type="button"
          className="download-file-btn"
          onClick={() => onDownload(file)}
          disabled={isDownloading}
          aria-label={`Download ${file.name}`}
          title={isDownloading ? 'Downloading…' : 'Download file'}
        >
          {isDownloading ? '…' : '↓'}
        </button>
        {canRemove && (
          <button type="button" className="remove-file-btn" onClick={() => onRemove(file.id)} title="Delete file" aria-label={`Delete ${file.name}`}>
            ✕
          </button>
        )}
      </div>
    </div>
  )
}

function FileUpload({ onFilesSelect, disabled }) {
  const [isDragging, setIsDragging] = useState(false)

  const handleFileInput = (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length && !disabled) onFilesSelect(files)
    e.target.value = ''
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = () => {
    setIsDragging(false)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setIsDragging(false)
    const files = Array.from(e.dataTransfer.files || [])
    if (files.length && !disabled) onFilesSelect(files)
  }

  return (
    <div
      className={`file-upload-area ${isDragging ? 'dragging' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        type="file"
        id="file-input"
        className="file-input-hidden"
        onChange={handleFileInput}
        multiple
        accept=".7z,.csv,.doc,.docx,.gif,.jpeg,.jpg,.md,.mov,.mp3,.mp4,.pdf,.png,.ppt,.pptx,.rar,.txt,.wav,.webp,.xls,.xlsx,.zip"
        disabled={disabled}
        style={{ display: 'none' }}
      />
      <label htmlFor="file-input" className="file-upload-label">
        <span className="upload-icon">📁</span>
        <span className="upload-text">{disabled ? 'Uploading…' : 'Click to upload or drag and drop'}</span>
        <span className="upload-subtext">PDF, Office files, images, text and common archives · 25 MB max</span>
      </label>
    </div>
  )
}

// Global files state indexed by projectId
export default function FilesSection({ projectId, canWrite, isProjectOwner, currentUserId }) {
  const [files, setFiles] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState('')
  const [fileToDelete, setFileToDelete] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [downloadingFileId, setDownloadingFileId] = useState(null)
  const notify = useToast()

  useEffect(() => {
    const controller = new AbortController()
    getFiles(projectId, controller.signal)
      .then((loaded) => setFiles(loaded.map((file) => ({
        id: file.id,
        projectId,
        userId: file.user_id,
        name: file.filename,
        type: file.filename.split('.').pop(),
        size: file.size_bytes,
        uploaderName: file.uploader_name,
        uploadedAt: file.uploaded_at,
        url: file.file_url,
      }))))
      .catch((loadError) => {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false)
      })
    return () => controller.abort()
  }, [projectId])

  const handleFilesSelect = async (selectedFiles) => {
    setIsUploading(true)
    setError('')
    const uploadedFiles = []
    const uploadErrors = []
    for (const file of selectedFiles) {
      try {
        const created = await uploadFile(projectId, file)
        uploadedFiles.push({
          id: created.id,
          projectId,
          userId: created.user_id,
          name: created.filename,
          type: created.filename.split('.').pop(),
          size: created.size_bytes,
          uploaderName: created.uploader_name,
          uploadedAt: created.uploaded_at,
          url: created.file_url,
        })
      } catch (uploadError) {
        uploadErrors.push(`${file.name}: ${uploadError.message}`)
      }
    }
    if (uploadedFiles.length) setFiles((current) => [...current, ...uploadedFiles])
    if (uploadErrors.length) {
      const message = uploadErrors.join('; ')
      setError(message)
      notify(message, 'error')
    } else {
      notify(uploadedFiles.length === 1 ? 'File uploaded' : `${uploadedFiles.length} files uploaded`)
    }
    setIsUploading(false)
  }

  const handleDownloadFile = async (file) => {
    setDownloadingFileId(file.id)
    setError('')
    try {
      const contents = await downloadFile(file.id)
      const url = window.URL.createObjectURL(contents)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.name
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.URL.revokeObjectURL(url)
    } catch (downloadError) {
      setError(downloadError.message)
      notify(downloadError.message, 'error')
    } finally {
      setDownloadingFileId(null)
    }
  }

  const handleRemoveFile = async () => {
    if (!fileToDelete) return
    setIsDeleting(true)
    try {
      await deleteFile(fileToDelete.id)
      setFiles((current) => current.filter((file) => file.id !== fileToDelete.id))
      setFileToDelete(null)
      notify('File deleted')
    } catch (deleteError) {
      setError(deleteError.message)
      notify(deleteError.message, 'error')
    } finally {
      setIsDeleting(false)
    }
  }

  const totalSize = files.reduce((sum, file) => sum + file.size, 0)

  const formatTotalSize = (bytes) => {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i]
  }

  return (
    <div className="section-content files-section">
      <div className="files-header">
        <div className="files-info">
          <h3>Project Files</h3>
          <p className="files-subtitle">{isLoading ? 'Loading files…' : `${files.length} files · ${files.every((file) => Number.isFinite(file.size)) ? formatTotalSize(totalSize) : 'total size unavailable'}`}</p>
        </div>
      </div>

      {error && <ErrorState title="Files couldn't be updated" message={error} />}
      {canWrite && <FileUpload onFilesSelect={handleFilesSelect} disabled={isUploading} />}

      {isLoading ? <SkeletonCards count={2} /> : files.length === 0 && !error ? (
        <EmptyState icon="file" title="No files yet" description="Upload files to share with your team." />
      ) : (
        <div className="files-list">
          <div className="files-list-header">
            <span className="header-name">Name</span>
            <span className="header-size">Size</span>
            <span className="header-date">Date</span>
            <span className="header-actions">Actions</span>
          </div>
          {files.map((file) => (
            <FileCard
              key={file.id}
              file={file}
              onRemove={() => setFileToDelete(file)}
              onDownload={handleDownloadFile}
              isDownloading={downloadingFileId === file.id}
              canRemove={isProjectOwner || file.userId === currentUserId}
            />
          ))}
        </div>
      )}
      {fileToDelete && <ConfirmDialog title="Delete file?" description={`This will permanently delete “${fileToDelete.name}”.`} isPending={isDeleting} onCancel={() => setFileToDelete(null)} onConfirm={handleRemoveFile} />}
    </div>
  )
}
