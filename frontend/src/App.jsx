import { useState } from 'react'
import { BrowserRouter as Router, Link, Outlet, Route, Routes } from 'react-router-dom'
import './App.css'
import './workspace.css'
import Icon from './components/Icon.jsx'
import Navbar from './components/Navbar.jsx'
import Sidebar from './components/Sidebar.jsx'
import { ToastProvider } from './components/ToastProvider.jsx'
import { AuthProvider } from './auth/AuthContext.jsx'
import { PublicOnlyRoute, RequireAuth } from './auth/RouteGuards.jsx'
import Recover from './pages/Recover.jsx'
import Analytics from './pages/Analytics.jsx'
import Dashboard from './pages/Dashboard.jsx'
import MyTasks from './pages/MyTasks.jsx'
import Notifications from './pages/Notifications.jsx'
import Profile from './pages/Profile.jsx'
import ProjectWorkspace from './pages/ProjectWorkspace.jsx'
import Projects from './pages/Projects.jsx'
import Settings from './pages/Settings.jsx'
import AuthPreview from './pages/AuthPreview.jsx'

function AppLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)

  return (
    <div className="app-layout">
      <button
        type="button"
        className={`sidebar-backdrop${isSidebarOpen ? ' visible' : ''}`}
        onClick={() => setIsSidebarOpen(false)}
        aria-label="Close navigation menu"
        tabIndex={isSidebarOpen ? 0 : -1}
      />
      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />
      <main className="main-content">
        <a className="skip-link" href="#main-content">Skip to content</a>
        <Navbar onMenuClick={() => setIsSidebarOpen((open) => !open)} isSidebarOpen={isSidebarOpen} />
        <div id="main-content" className="page-shell">
          <Outlet />
        </div>
      </main>
    </div>
  )
}

function NotFound() {
  return (
    <section className="not-found-page">
      <div className="not-found-icon"><Icon name="search" size={24} /></div>
      <p className="eyebrow">404 · Page not found</p>
      <h1 className="page-heading">That page isn't here.</h1>
      <p className="page-description">The link may be outdated, or the page may have moved.</p>
      <Link className="button button-primary" to="/">Back to dashboard</Link>
    </section>
  )
}

function App() {
  return (
    <ToastProvider>
      <Router>
        <AuthProvider>
          <Routes>
            <Route element={<RequireAuth />}>
              <Route element={<AppLayout />}>
                <Route path="/" element={<Dashboard />} />
                <Route path="/projects" element={<Projects />} />
                <Route path="/projects/:projectId" element={<ProjectWorkspace />} />
                <Route path="/tasks" element={<MyTasks />} />
                <Route path="/notifications" element={<Notifications />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/analytics" element={<Analytics />} />
                <Route path="/settings" element={<Settings />} />
              </Route>
            </Route>
            <Route path="/recover" element={<Recover />} />
            <Route path="/login" element={<PublicOnlyRoute><AuthPreview mode="login" /></PublicOnlyRoute>} />
            <Route path="/signup" element={<PublicOnlyRoute><AuthPreview mode="signup" /></PublicOnlyRoute>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </Router>
    </ToastProvider>
  )
}

export default App
