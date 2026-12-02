import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// Automatically attach workspace session token (when Workspace Lock is enabled) to API calls
const originalFetch = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
  const token = localStorage.getItem('dfs_auth_token');
  if (token && (url.startsWith('/api') || url.includes('/api/'))) {
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return originalFetch(input, { ...init, headers });
  }
  return originalFetch(input, init);
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
