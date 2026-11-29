// PDF export is optional: do not block conversation startup on these large libraries.
const pdfLibraryLoads = new Map();
function ensurePdfExportLibraries() {
    return Promise.all([
        ['/public/js/jspdf.umd.min.js', () => typeof window.jspdf?.jsPDF === 'function'],
        ['/public/js/html2canvas.min.js', () => typeof window.html2canvas === 'function'],
    ].map(([src, ready]) => {
        if (ready()) return Promise.resolve();
        if (!pdfLibraryLoads.has(src)) {
            const pending = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = src;
                script.onload = () => ready() ? resolve() : reject(new Error('PDF library failed to initialize'));
                script.onerror = () => { script.remove(); reject(new Error('Could not load PDF export libraries. Please try again.')); };
                document.head.appendChild(script);
            }).catch(error => { pdfLibraryLoads.delete(src); throw error; });
            pdfLibraryLoads.set(src, pending);
        }
        return pdfLibraryLoads.get(src);
    }));
}

/**
 * Artifacts Loader JavaScript
 * Handles loading artifact data from the server and updating the artifacts panel
 */

// Global helper functions
window.showToast = function(message, type = 'info') {
    // Get or create toast container
    let toastContainer = document.getElementById('toast-container');
    if (!toastContainer) {
        toastContainer = document.createElement('div');
        toastContainer.id = 'toast-container';
        toastContainer.className = 'messages';
        document.body.appendChild(toastContainer);
    }
    
    const toast = document.createElement('div');
    toast.className = `alert alert-${type}`;
    toast.textContent = message;
    
    // Make toast clickable to dismiss
    toast.addEventListener('click', function() {
        this.style.animation = 'fadeOut 0.3s ease-out forwards';
        setTimeout(() => this.remove(), 300);
    });
    
    toastContainer.appendChild(toast);
    
    // Auto-remove toast after 5 seconds (CSS animation handles the fade out)
    setTimeout(() => {
        if (toast.parentNode) {
            toast.remove();
        }
    }, 5500); // 5s display + 0.5s fade out
};

window.getCookie = function(name) {
    let cookieValue = null;
    if (document.cookie && document.cookie !== '') {
        const cookies = document.cookie.split(';');
        for (let i = 0; i < cookies.length; i++) {
            const cookie = cookies[i].trim();
            if (cookie.substring(0, name.length + 1) === (name + '=')) {
                cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
                break;
            }
        }
    }
    return cookieValue;
};

// Make showLinearProjectSelectionPopup globally accessible
window.showLinearProjectSelectionPopup = async function(projectId, teams) {
    const showToast = window.showToast;
    const getCookie = window.getCookie;
    
    // Create popup overlay
    const overlay = document.createElement('div');
    overlay.className = 'linear-popup-overlay';
    overlay.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.7); z-index: 10000; display: flex; align-items: center; justify-content: center;';
    
    // Create popup container
    const popup = document.createElement('div');
    popup.className = 'linear-popup';
    popup.style.cssText = 'background: #2a2a2a; padding: 30px; border-radius: 8px; max-width: 500px; width: 90%; max-height: 80vh; overflow-y: auto; box-shadow: 0 4px 20px rgba(0,0,0,0.5);';
    
    // Check if we have teams
    if (!teams || teams.length === 0) {
        popup.innerHTML = `
            <h3 style="color: #fff; margin-bottom: 20px;">No Linear Teams Found</h3>
            <p style="color: #ccc; margin-bottom: 20px;">Please make sure your Linear API key has access to at least one team.</p>
            <button class="close-popup-btn" style="background: #666; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer;">Close</button>
        `;
        overlay.appendChild(popup);
        document.body.appendChild(overlay);
        
        popup.querySelector('.close-popup-btn').addEventListener('click', () => {
            overlay.remove();
        });
        return;
    }
    
    // Get current project info
    const projectResponse = await fetch(`/projects/${projectId}/?format=json`);
    const projectData = await projectResponse.json();
    const currentLinearProjectId = projectData.linear_project_id;
    
    let popupHTML = `
        <h3 style="color: #fff; margin-bottom: 20px;">Sync with Linear Team</h3>
        <div class="linear-teams-container">
    `;
    
    // Always show team selection
    popupHTML += `
        <div style="margin-bottom: 20px;">
            <label style="color: #ccc; display: block; margin-bottom: 8px;">Select Team:</label>
            <select id="linear-team-select" style="width: 100%; padding: 8px; background: #1a1a1a; border: 1px solid #444; color: #fff; border-radius: 4px;">
                ${teams.map(team => `<option value="${team.id}">${team.name}</option>`).join('')}
            </select>
        </div>
    `;
    
    popupHTML += `
        <div style="display: flex; justify-content: flex-end; gap: 10px;">
            <button class="cancel-popup-btn" style="background: #666; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer;">Cancel</button>
            <button class="confirm-popup-btn" style="background: #5856d6; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer;">Sync with Selected Team</button>
        </div>
    </div>
    `;
    
    popup.innerHTML = popupHTML;
    overlay.appendChild(popup);
    document.body.appendChild(overlay);
    
    // Elements
    const teamSelect = popup.querySelector('#linear-team-select');
    // Project-related elements removed - syncing with teams only
    const confirmBtn = popup.querySelector('.confirm-popup-btn');
    const cancelBtn = popup.querySelector('.cancel-popup-btn');
    
    // Project-related code removed - syncing directly with teams
    
    // No team change handler needed since we're syncing with the selected team
    
    // Create project functionality removed - syncing with teams only
    /* Removed create project handler */
    
    // Cancel handler
    cancelBtn.addEventListener('click', () => {
        overlay.remove();
    });
    
    // Confirm handler
    confirmBtn.addEventListener('click', async () => {
        const selectedTeamId = teams.length === 1 ? teams[0].id : teamSelect.value;
        
        if (!selectedTeamId) {
            showToast('Please select a team', 'error');
            return;
        }
        
        // Save the selected team to the backend
        const saveResponse = await fetch(`/projects/${projectId}/update/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'X-CSRFToken': getCookie('csrftoken')
            },
            body: new URLSearchParams({
                'name': projectData.name || '',
                'description': projectData.description || '',
                'linear_sync_enabled': 'on',
                'linear_team_id': selectedTeamId,
                'linear_project_id': ''
            })
        });
        
        if (saveResponse.ok) {
            // Close popup
            overlay.remove();
            
            // Show progress overlay
            const progressOverlay = document.createElement('div');
            progressOverlay.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.8); display: flex; align-items: center; justify-content: center; z-index: 10000;';
            
            const progressContainer = document.createElement('div');
            progressContainer.style.cssText = 'background: #2a2a2a; padding: 30px; border-radius: 8px; min-width: 400px; text-align: center;';
            
            progressContainer.innerHTML = `
                <h3 style="color: #fff; margin-bottom: 20px;">Syncing with Linear</h3>
                <div style="margin-bottom: 15px;">
                    <div style="background: #444; height: 20px; border-radius: 10px; overflow: hidden;">
                        <div id="sync-progress-bar" style="background: #5856d6; height: 100%; width: 0%; transition: width 0.3s ease;"></div>
                    </div>
                </div>
                <p id="sync-progress-text" style="color: #ccc; margin: 0;">Initializing sync...</p>
            `;
            
            progressOverlay.appendChild(progressContainer);
            document.body.appendChild(progressOverlay);
            
            // Simulate progress while waiting for response
            const progressBar = document.getElementById('sync-progress-bar');
            const progressText = document.getElementById('sync-progress-text');
            
            progressBar.style.width = '20%';
            progressText.textContent = 'Connecting to Linear...';
            
            try {
                const syncResponse = await fetch(`/projects/${projectId}/api/linear/sync/`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': getCookie('csrftoken')
                    },
                });
                
                progressBar.style.width = '60%';
                progressText.textContent = 'Processing items...';
                
                const syncData = await syncResponse.json();
                
                progressBar.style.width = '100%';
                
                if (syncData.success) {
                    progressText.textContent = `Synced ${syncData.results?.created || 0} items successfully!`;
                    
                    // Show completion for a moment
                    setTimeout(() => {
                        progressOverlay.remove();
                        showToast(syncData.message || 'Tasks synced successfully!', 'success');
                        // Reload the checklist if ArtifactsLoader is available
                        if (window.ArtifactsLoader && window.ArtifactsLoader.loadChecklist) {
                            window.ArtifactsLoader.loadChecklist(projectId);
                        }
                    }, 1500);
                } else {
                    progressText.textContent = 'Sync failed!';
                    progressBar.style.background = '#f44336';
                    
                    setTimeout(() => {
                        progressOverlay.remove();
                        showToast(syncData.error || 'Failed to sync tasks', 'error');
                    }, 1500);
                }
            } catch (error) {
                progressBar.style.width = '100%';
                progressBar.style.background = '#f44336';
                progressText.textContent = 'Network error!';
                
                setTimeout(() => {
                    progressOverlay.remove();
                    showToast('Network error during sync', 'error');
                }, 1500);
            }
        } else {
            showToast('Failed to save Linear team selection', 'error');
        }
    });
    
    // Close on overlay click
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            overlay.remove();
        }
    });
};

document.addEventListener('DOMContentLoaded', function() {
    
    // Helper function to get current conversation ID from URL or global variables
    function getCurrentConversationId() {
        // Try to get conversation ID from URL first
        const urlParams = new URLSearchParams(window.location.search);
        const urlConversationId = urlParams.get('conversation_id');
        
        if (urlConversationId) {
            return urlConversationId;
        }
        
        // Then try from path (format: /chat/conversation/{id}/)
        const pathMatch = window.location.pathname.match(/\/chat\/conversation\/(\d+)\//);
        if (pathMatch && pathMatch[1]) {
            return pathMatch[1];
        }
        
        // Try global variables if available
        if (window.conversation_id) {
            return window.conversation_id;
        }
        
        if (window.CONVERSATION_DATA && window.CONVERSATION_DATA.id) {
            return window.CONVERSATION_DATA.id;
        }
        
        return null;
    }
    
    // Helper function to get current project ID from URL path only
    function getCurrentProjectId() {
        const pathParts = window.location.pathname.split('/').filter(part => part);
        // Chat page: /chat/project/{id}/...
        if (pathParts.length >= 3 && pathParts[0] === 'chat' && pathParts[1] === 'project') {
            return pathParts[2];
        }
        // Dashboard page: /projects/{id}?tab=documents
        if (pathParts.length >= 2 && pathParts[0] === 'projects') {
            return pathParts[1];
        }
        // Fallback to the id the file browser was loaded with.
        if (window.currentFileBrowserProjectId) {
            return window.currentFileBrowserProjectId;
        }
        console.error('[ArtifactsLoader] No project ID found in path.');
        throw new Error('No project ID found in path.');
    }

    // Helper function to get CSRF token
    function getCsrfToken() {
        // Try to get it from the meta tag first (Django's standard location)
        const metaToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
        if (metaToken) {
            return metaToken;
        }
        
        // Then try the input field (another common location)
        const inputToken = document.querySelector('[name=csrfmiddlewaretoken]')?.value;
        if (inputToken) {
            return inputToken;
        }
        
        // Finally try to get it from cookies
        const cookieValue = document.cookie
            .split('; ')
            .find(row => row.startsWith('csrftoken='))
            ?.split('=')[1];
        
        if (cookieValue) {
            return cookieValue;
        }
        
        console.error('[ArtifactsLoader] CSRF token not found in any location');
        return '';
    }

    // The modal mounts on <body>, outside the artifacts panel — so its styles can't
    // live in the panel's injected <style>, and tickets.css isn't loaded on the chat
    // page at all. Inject once, on demand.
    function ensureEpicModalStyles() {
        if (document.getElementById('lfg-epic-modal-styles')) return;
        const st = document.createElement('style');
        st.id = 'lfg-epic-modal-styles';
        st.textContent = `
.lfg-epic-modal-backdrop{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.55);
  display:flex;align-items:center;justify-content:center;padding:24px;}
.lfg-epic-modal{width:min(680px,100%);max-height:84vh;overflow:auto;border-radius:14px;
  background:var(--card-bg,#fff);color:var(--text-color,#0f172a);
  border:1px solid var(--border-color,#e2e8f0);box-shadow:0 24px 60px rgba(0,0,0,.35);}
.lfg-epic-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;
  padding:20px 22px 14px;border-bottom:1px solid var(--border-color,#e2e8f0);}
.lfg-epic-modal-key{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;
  font-weight:700;color:#8b5cf6;margin-bottom:4px;}
.lfg-epic-modal-title{margin:0;font-size:18px;font-weight:650;line-height:1.3;}
.lfg-epic-modal-close{background:none;border:none;cursor:pointer;font-size:15px;padding:4px 6px;
  color:var(--text-secondary,#94a3b8);}
.lfg-epic-modal-body{padding:18px 22px 24px;}
.lfg-epic-goal{margin:0 0 14px;font-size:14px;line-height:1.55;color:var(--text-secondary,#64748b);}
.lfg-epic-meta{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:14px;}
.lfg-epic-meta .lfg-epic-state{font-size:9.5px;font-weight:700;letter-spacing:.04em;
  text-transform:uppercase;padding:2px 7px;border-radius:5px;background:rgba(148,163,184,.18);}
.lfg-epic-branch,.lfg-epic-base{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
  font-size:11px;color:var(--text-secondary,#64748b);background:rgba(127,127,127,.12);
  border-radius:6px;padding:3px 8px;display:inline-flex;align-items:center;gap:6px;
  max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.lfg-epic-note,.lfg-epic-blockers{font-size:12.5px;line-height:1.5;border-radius:8px;
  padding:10px 12px;margin-bottom:14px;}
.lfg-epic-note{background:rgba(59,130,246,.1);color:#2563eb;}
.lfg-epic-blockers{background:rgba(239,68,68,.1);color:#dc2626;}
.lfg-epic-blockers ul{margin:6px 0 0;padding-left:18px;}
.lfg-epic-section{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;
  color:var(--text-secondary,#94a3b8);margin:20px 0 8px;display:flex;align-items:center;gap:8px;}
.lfg-epic-count{font-size:10px;font-weight:600;letter-spacing:0;background:rgba(127,127,127,.15);
  border-radius:999px;padding:1px 7px;}
.lfg-epic-list{list-style:none;margin:0;padding:0;}
.lfg-epic-list li{display:flex;align-items:center;gap:9px;font-size:13px;padding:7px 0;
  border-bottom:1px solid var(--border-color,#eef2f7);}
.lfg-epic-list li:last-child{border-bottom:none;}
.lfg-epic-list i{font-size:11px;opacity:.55;flex:none;}
.lfg-epic-tkey{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10.5px;
  font-weight:700;color:#8b5cf6;background:rgba(139,92,246,.12);
  border:1px solid rgba(139,92,246,.25);border-radius:5px;padding:1px 6px;flex:none;}
.lfg-epic-dim{color:var(--text-secondary,#94a3b8);font-size:11.5px;margin-left:auto;flex:none;}
[data-theme="dark"] .lfg-epic-modal{background:#161616;color:#e2e8f0;border-color:#2a2a2a;}
[data-theme="dark"] .lfg-epic-modal-head{border-bottom-color:#2a2a2a;}
[data-theme="dark"] .lfg-epic-list li{border-bottom-color:#232323;}
[data-theme="dark"] .lfg-epic-note{color:#93c5fd;}
[data-theme="dark"] .lfg-epic-blockers{color:#fca5a5;}
`;
        document.head.appendChild(st);
    }

    // ── Epic detail modal ────────────────────────────────────────────────
    // The whole delivery unit in one place: what it delivers, where its code
    // lives, the docs it draws on, and every ticket in it. This is the view a
    // client can act on — "here is the feature, approve it or send it back".
    async function openEpicDetail(projectId, epicId) {
        if (!epicId) return;
        const esc = (v) => String(v == null ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

        ensureEpicModalStyles();
        document.querySelectorAll('.lfg-epic-modal-backdrop').forEach(n => n.remove());
        const backdrop = document.createElement('div');
        backdrop.className = 'lfg-epic-modal-backdrop';
        backdrop.innerHTML = '<div class="lfg-epic-modal"><div class="lfg-epic-modal-body">Loading…</div></div>';
        document.body.appendChild(backdrop);

        const close = () => backdrop.remove();
        backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
        document.addEventListener('keydown', function onEsc(e) {
            if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onEsc); }
        });

        let data;
        try {
            const r = await fetch(`/api/epics/${epicId}`);
            data = await r.json();
            if (!r.ok || data.error) throw new Error(data.error || 'Failed to load epic');
        } catch (err) {
            backdrop.querySelector('.lfg-epic-modal-body').textContent = 'Could not load this epic.';
            return;
        }

        const e = data.epic || {};
        const statusLabel = String(e.status || '').replace('_', ' ');
        const docs = data.docs || [];
        const tickets = data.tickets || [];

        const blockers = (data.mergeBlockers || []).map(b => `<li>${esc(b.message)}</li>`).join('');
        const stacked = data.stackedOn
            ? `<div class="lfg-epic-note">Built on top of <strong>${esc(data.stackedOn.epicKey || '')} ${esc(data.stackedOn.name)}</strong> (${esc(String(data.stackedOn.status).replace('_',' '))}) — this can't go live until that one does.</div>`
            : '';

        backdrop.querySelector('.lfg-epic-modal').innerHTML = `
            <div class="lfg-epic-modal-head">
                <div>
                    <div class="lfg-epic-modal-key">${esc(e.epicKey || '')}</div>
                    <h2 class="lfg-epic-modal-title">${esc(e.name || 'Epic')}</h2>
                </div>
                <button class="lfg-epic-modal-close" title="Close"><i class="fas fa-times"></i></button>
            </div>
            <div class="lfg-epic-modal-body">
                ${e.goal ? `<p class="lfg-epic-goal">${esc(e.goal)}</p>` : ''}

                <div class="lfg-epic-meta">
                    <span class="lfg-epic-state lfg-epic-${esc(e.status || 'draft')}">${esc(statusLabel)}</span>
                    ${e.branch ? `<span class="lfg-epic-branch" title="This epic's anchor branch — every ticket in it is cut from here and merged back into it"><i class="fas fa-code-branch"></i> ${esc(e.branch)}</span>` : ''}
                    ${e.baseBranch ? `<span class="lfg-epic-base" title="What the anchor was cut from${e.baseSha ? ' @ ' + esc(e.baseSha.slice(0,7)) : ''}">from ${esc(e.baseBranch)}${e.baseSha ? ' @ ' + esc(e.baseSha.slice(0, 7)) : ''}</span>` : ''}
                </div>
                ${stacked}
                ${blockers ? `<div class="lfg-epic-blockers"><strong>Not ready to go live:</strong><ul>${blockers}</ul></div>` : ''}

                <h3 class="lfg-epic-section">Documents <span class="lfg-epic-count">${docs.length}</span></h3>
                ${docs.length
                    ? `<ul class="lfg-epic-list">${docs.map(d => `<li><i class="fas fa-file-lines"></i> ${esc(d.name)} <span class="lfg-epic-dim">${esc(d.fileType)}</span></li>`).join('')}</ul>`
                    : `<p class="lfg-epic-dim">No documents linked yet.</p>`}

                <h3 class="lfg-epic-section">Tickets <span class="lfg-epic-count">${tickets.length}</span></h3>
                ${tickets.length
                    ? `<ul class="lfg-epic-list">${tickets.map(t => `<li>
                            <span class="lfg-epic-tkey">${esc(t.ticketKey || '')}</span>
                            ${esc(t.name)}
                            <span class="lfg-epic-dim">${esc(String(t.status || 'open').replace('_', ' '))}</span>
                       </li>`).join('')}</ul>`
                    : `<p class="lfg-epic-dim">No tickets in this epic yet.</p>`}
            </div>`;
        backdrop.querySelector('.lfg-epic-modal-close').addEventListener('click', close);

    }
    window.openEpicDetail = openEpicDetail;

    // Initialize the artifact loaders immediately
    window.ArtifactsLoader = {
        /**
         * Get the current project ID from various sources
         * @returns {number|null} The current project ID or null if not found
         */
        getCurrentProjectId: getCurrentProjectId,
        ticketModalState: {
            list: [],
            index: -1,
            projectId: null,
            onEdit: null,
            onDelete: null,
            onExecute: null
        },
        _ticketModalElements: null,
        _ticketModalHelpers: null,
        // Open the FULL rich ticket view (Details/Actions/Tasks/Preview/Git/Addenda/Server
        // Logs — the same drawer as the Tickets page) as a right-side SIDEBAR, embedded via
        // an iframe in "embed" mode. Replaces the old centered ticket popup so the view is
        // consistent and users can hop between the chat and the ticket without a modal.
        openTicketSidebar: function(ticketId) {
            var pid = window.currentProjectId || (this.ticketModalState && this.ticketModalState.projectId);
            if (!pid || !ticketId) return;
            if (!document.getElementById('lfg-ticket-sidebar-style')) {
                var st = document.createElement('style');
                st.id = 'lfg-ticket-sidebar-style';
                st.textContent = '#lfg-ticket-sidebar{position:fixed;top:0;right:0;height:100vh;width:820px;max-width:96vw;min-width:420px;z-index:10050;background:var(--card-bg,#0d0d0d);box-shadow:-4px 0 24px rgba(0,0,0,0.4);transform:translateX(100%);transition:transform .28s ease;display:flex;flex-direction:column;}#lfg-ticket-sidebar.active{transform:translateX(0);}#lfg-ticket-sidebar.resizing{transition:none;user-select:none;}#lfg-ticket-sidebar iframe{flex:1;border:0;width:100%;height:100%;background:var(--card-bg,#0d0d0d);}#lfg-ticket-sidebar.resizing iframe{pointer-events:none;}#lfg-ticket-sidebar-close{position:absolute;top:12px;left:-42px;width:34px;height:34px;border-radius:9px;border:none;background:var(--card-bg,#0d0d0d);color:var(--text-color,#e0e0e0);cursor:pointer;font-size:18px;line-height:1;box-shadow:-2px 2px 10px rgba(0,0,0,.35);}#lfg-ticket-sidebar-resize{position:absolute;top:0;left:-3px;width:8px;height:100%;cursor:ew-resize;z-index:2;}#lfg-ticket-sidebar-resize:hover{background:rgba(124,58,237,.35);}#lfg-ticket-sidebar:not(.active){pointer-events:none;}#lfg-ticket-sidebar:not(.active) #lfg-ticket-sidebar-close,#lfg-ticket-sidebar:not(.active) #lfg-ticket-sidebar-resize{display:none;}';
                document.head.appendChild(st);
            }
            var panel = document.getElementById('lfg-ticket-sidebar');
            if (!panel) {
                panel = document.createElement('div');
                panel.id = 'lfg-ticket-sidebar';
                panel.innerHTML = '<div id="lfg-ticket-sidebar-resize" title="Drag to resize"></div><button id="lfg-ticket-sidebar-close" title="Close ticket">&times;</button><iframe id="lfg-ticket-sidebar-frame" title="Ticket"></iframe>';
                document.body.appendChild(panel);
                panel.querySelector('#lfg-ticket-sidebar-close').addEventListener('click', function() { panel.classList.remove('active'); });
                document.addEventListener('keydown', function(e) { if (e.key === 'Escape' && panel.classList.contains('active')) panel.classList.remove('active'); });
                // Drag the left edge to resize the sidebar width (persisted for the session).
                (function() {
                    var handle = panel.querySelector('#lfg-ticket-sidebar-resize');
                    var startX = 0, startW = 0, dragging = false;
                    var saved = parseInt(sessionStorage.getItem('lfg_ticket_sidebar_w') || '', 10);
                    if (saved && saved > 300) panel.style.width = Math.min(saved, Math.round(window.innerWidth * 0.96)) + 'px';
                    handle.addEventListener('mousedown', function(e) {
                        dragging = true; startX = e.clientX; startW = panel.getBoundingClientRect().width;
                        panel.classList.add('resizing'); e.preventDefault();
                    });
                    document.addEventListener('mousemove', function(e) {
                        if (!dragging) return;
                        if (e.buttons === 0) { dragging = false; panel.classList.remove('resizing'); return; }
                        var w = startW + (startX - e.clientX); // drag left = wider
                        w = Math.max(420, Math.min(w, Math.round(window.innerWidth * 0.96)));
                        panel.style.width = w + 'px';
                    });
                    document.addEventListener('mouseup', function() {
                        if (!dragging) return;
                        dragging = false; panel.classList.remove('resizing');
                        sessionStorage.setItem('lfg_ticket_sidebar_w', String(Math.round(panel.getBoundingClientRect().width)));
                    });
                })();
            }
            panel.querySelector('#lfg-ticket-sidebar-frame').src = '/projects/' + encodeURIComponent(pid) + '/tickets?embed=' + encodeURIComponent(ticketId);
            requestAnimationFrame(function() { panel.classList.add('active'); });
        },
        getTicketModalHelpers: function() {
            if (this._ticketModalHelpers) {
                return this._ticketModalHelpers;
            }

            const self = this;
            const modalState = this.ticketModalState;
            let modalElements = this._ticketModalElements || {};
            let eventsBound = false;

            function escapeHtml(value) {
                if (value === null || value === undefined) {
                    return '';
                }
                return String(value)
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;')
                    .replace(/'/g, '&#39;');
            }

            function renderMarkdownContent(content) {
                if (!content) {
                    return '<p class="ticket-modal-empty">No description provided.</p>';
                }
                try {
                    if (typeof marked !== 'undefined') {
                        return marked.parse(content);
                    }
                } catch (error) {
                    console.error('[ArtifactsLoader] Error parsing markdown content:', error);
                }
                return escapeHtml(content).replace(/\n/g, '<br>');
            }

            function renderValueBlock(value) {
                if (value === null || value === undefined) {
                    return '';
                }
                if (Array.isArray(value)) {
                    if (value.length === 0) {
                        return '';
                    }
                    return `<ul>${value.map(item => `<li>${escapeHtml(typeof item === 'string' ? item : JSON.stringify(item))}</li>`).join('')}</ul>`;
                }
                if (typeof value === 'object') {
                    if (Object.keys(value).length === 0) {
                        return '';
                    }
                    return `<pre>${escapeHtml(JSON.stringify(value, null, 2))}</pre>`;
                }
                if (typeof value === 'string') {
                    const trimmed = value.trim();
                    if (!trimmed || trimmed === '{}' || trimmed === '[]' || trimmed === 'null' || trimmed === 'undefined') {
                        return '';
                    }
                    return renderMarkdownContent(value);
                }
                return escapeHtml(String(value));
            }

            function formatExecutionNotes(notes) {
                if (!notes || !notes.trim()) {
                    return '<p class="ticket-modal-empty">No execution notes available.</p>';
                }

                const lines = notes.split('\n');
                let formattedHtml = '<div class="execution-notes-timeline">';

                for (let i = 0; i < lines.length; i++) {
                    const line = lines[i];

                    // Check if this line is a timestamp header like "[2025-01-04 12:30] Message"
                    const timestampMatch = line.match(/^\[(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\]\s*(.+)$/);

                    if (timestampMatch) {
                        const timestamp = timestampMatch[1];
                        const message = timestampMatch[2];

                        // Determine the icon and class based on the message content
                        let icon = 'circle';
                        let itemClass = 'note-item';

                        if (message.toLowerCase().includes('started') || message.toLowerCase().includes('beginning')) {
                            icon = 'play-circle';
                            itemClass += ' note-item-start';
                        } else if (message.toLowerCase().includes('completed') || message.toLowerCase().includes('finished') || message.toLowerCase().includes('success')) {
                            icon = 'check-circle';
                            itemClass += ' note-item-success';
                        } else if (message.toLowerCase().includes('error') || message.toLowerCase().includes('failed')) {
                            icon = 'exclamation-circle';
                            itemClass += ' note-item-error';
                        } else if (message.toLowerCase().includes('iteration')) {
                            icon = 'sync';
                            itemClass += ' note-item-iteration';
                        } else if (message.toLowerCase().includes('workspace') || message.toLowerCase().includes('provisioning')) {
                            icon = 'server';
                            itemClass += ' note-item-workspace';
                        }

                        formattedHtml += `
                            <div class="${itemClass}">
                                <div class="note-icon">
                                    <i class="fas fa-${icon}"></i>
                                </div>
                                <div class="note-content">
                                    <div class="note-timestamp">${escapeHtml(timestamp)}</div>
                                    <div class="note-message">${escapeHtml(message)}</div>
                                </div>
                            </div>
                        `;
                    } else if (line.trim().startsWith('=') || line.trim().startsWith('-')) {
                        // Separator lines
                        if (line.trim().length > 10) {
                            formattedHtml += `<div class="note-separator"></div>`;
                        }
                    } else if (line.trim()) {
                        // Regular content lines (could be part of a multi-line note)
                        formattedHtml += `
                            <div class="note-item note-item-content">
                                <div class="note-content">
                                    <div class="note-message">${escapeHtml(line)}</div>
                                </div>
                            </div>
                        `;
                    }
                }

                formattedHtml += '</div>';
                return formattedHtml;
            }

            function formatStatus(value) {
                if (!value) {
                    return 'Open';
                }
                return value.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
            }

            function formatTitleCase(value, fallback = '') {
                const source = value || fallback;
                if (!source) {
                    return '';
                }
                return String(source)
                    .toLowerCase()
                    .replace(/(^|\s|[_-])(\w)/g, (_, sep, char) => `${sep === '_' || sep === '-' ? ' ' : sep}${char.toUpperCase()}`)
                    .trim();
            }

            function slugify(value) {
                return String(value || '')
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '') || 'default';
            }

            function applyPill(element, value, formatter, datasetKey) {
                if (!element) {
                    return;
                }
                if (!value) {
                    element.style.display = 'none';
                    element.textContent = '';
                    if (datasetKey) {
                        element.dataset[datasetKey] = '';
                    }
                    return;
                }
                const formatted = formatter ? formatter(value) : value;
                element.style.display = '';
                element.textContent = formatted;
                if (datasetKey) {
                    element.dataset[datasetKey] = slugify(value);
                }
            }

            function cacheModalElements() {
                const priorityElement = document.getElementById('ticket-modal-priority-text');

                modalElements = {
                    overlay: document.getElementById('ticket-modal-overlay'),
                    container: document.getElementById('ticket-modal'),
                    closeBtn: document.getElementById('ticket-modal-close'),
                    prevBtn: document.getElementById('ticket-modal-prev'),
                    nextBtn: document.getElementById('ticket-modal-next'),
                    editBtn: document.getElementById('ticket-modal-edit'),
                    logsBtn: document.getElementById('ticket-modal-logs'),
                    deleteBtn: document.getElementById('ticket-modal-delete'),
                    executeBtn: document.getElementById('ticket-modal-execute'),
                    name: document.getElementById('ticket-modal-name'),
                    subtitle: document.getElementById('ticket-modal-subtitle'),
                    status: document.getElementById('ticket-modal-status-chip'),
                    complexityChip: document.getElementById('ticket-modal-complexity-chip'),
                    priorityText: priorityElement,
                    priorityWrapper: priorityElement ? priorityElement.closest('.ticket-meta-inline-item') : null,
                    assigned: document.getElementById('ticket-modal-assigned'),
                    worktree: document.getElementById('ticket-modal-worktree'),
                    description: document.getElementById('ticket-modal-description'),
                    acceptanceSection: document.getElementById('ticket-modal-acceptance-section'),
                    acceptance: document.getElementById('ticket-modal-acceptance'),
                    detailsSection: document.getElementById('ticket-modal-details-section'),
                    details: document.getElementById('ticket-modal-details'),
                    uiSection: document.getElementById('ticket-modal-ui-section'),
                    ui: document.getElementById('ticket-modal-ui'),
                    specSection: document.getElementById('ticket-modal-spec-section'),
                    spec: document.getElementById('ticket-modal-spec'),
                    dependenciesSection: document.getElementById('ticket-modal-dependencies-section'),
                    dependencies: document.getElementById('ticket-modal-dependencies'),
                    linearSection: document.getElementById('ticket-modal-linear-section'),
                    linear: document.getElementById('ticket-modal-linear'),
                    notesSection: document.getElementById('ticket-modal-notes-section'),
                    notes: document.getElementById('ticket-modal-notes')
                };
                self._ticketModalElements = modalElements;
            }

            function updateNavigationControls() {
                if (!modalElements.prevBtn || !modalElements.nextBtn) {
                    return;
                }
                modalElements.prevBtn.disabled = modalState.index <= 0;
                modalElements.nextBtn.disabled = modalState.index >= modalState.list.length - 1 || modalState.list.length === 0;
            }

            function updateActionVisibility() {
                if (modalElements.editBtn) {
                    modalElements.editBtn.style.display = modalState.onEdit ? '' : 'none';
                }
                if (modalElements.deleteBtn) {
                    modalElements.deleteBtn.style.display = modalState.onDelete ? '' : 'none';
                }
                if (modalElements.executeBtn) {
                    modalElements.executeBtn.style.display = modalState.onExecute ? '' : 'none';
                }
            }

            function populateModal(ticket) {
                if (!ticket || !modalElements.container) {
                    return;
                }

                if (modalElements.name) {
                    modalElements.name.textContent = ticket.name || 'Untitled Ticket';
                }
                if (modalElements.subtitle) {
                    modalElements.subtitle.textContent = ticket.id ? `Ticket #${ticket.id}` : '';
                }
                if (modalElements.status) {
                    applyPill(modalElements.status, ticket.status || 'open', value => formatStatus(value).toUpperCase(), 'state');
                }
                if (modalElements.complexityChip) {
                    const complexityLabel = ticket.complexity || 'medium';
                    applyPill(modalElements.complexityChip, complexityLabel, value => formatTitleCase(value, 'Medium').toUpperCase(), 'level');
                }
                if (modalElements.priorityText) {
                    const priorityValue = formatTitleCase(ticket.priority, '');
                    if (priorityValue) {
                        modalElements.priorityText.textContent = priorityValue;
                        if (modalElements.priorityWrapper) {
                            modalElements.priorityWrapper.style.display = 'inline-flex';
                        }
                    } else {
                        modalElements.priorityText.textContent = '';
                        if (modalElements.priorityWrapper) {
                            modalElements.priorityWrapper.style.display = 'none';
                        }
                    }
                }
                if (modalElements.assigned) {
                    modalElements.assigned.textContent = formatTitleCase(ticket.role, 'Agent');
                }
                if (modalElements.worktree) {
                    modalElements.worktree.textContent = ticket.requires_worktree ? 'Required' : 'Not Required';
                }
                if (modalElements.description) {
                    modalElements.description.innerHTML = renderMarkdownContent(ticket.description || '');
                }

                if (modalElements.acceptanceSection) {
                    const criteria = ticket.acceptanceCriteria ?? ticket.acceptance_criteria;
                    if (Array.isArray(criteria) && criteria.length > 0) {
                        modalElements.acceptanceSection.style.display = '';
                        modalElements.acceptance.innerHTML = `<ul>${criteria.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
                    } else {
                        modalElements.acceptanceSection.style.display = 'none';
                        modalElements.acceptance.innerHTML = '';
                    }
                }

                if (modalElements.detailsSection) {
                    if (ticket.details && Object.keys(ticket.details || {}).length > 0) {
                        modalElements.detailsSection.style.display = '';
                        modalElements.details.innerHTML = `<pre>${escapeHtml(JSON.stringify(ticket.details, null, 2))}</pre>`;
                    } else {
                        modalElements.detailsSection.style.display = 'none';
                        modalElements.details.innerHTML = '';
                    }
                }

                if (modalElements.uiSection) {
                    const uiContent = renderValueBlock(ticket.ui_requirements);
                    if (uiContent) {
                        modalElements.uiSection.style.display = '';
                        modalElements.ui.innerHTML = uiContent;
                    } else {
                        modalElements.uiSection.style.display = 'none';
                        modalElements.ui.innerHTML = '';
                    }
                }

                if (modalElements.specSection) {
                    const specContent = renderValueBlock(ticket.component_specs);
                    if (specContent) {
                        modalElements.specSection.style.display = '';
                        modalElements.spec.innerHTML = specContent;
                    } else {
                        modalElements.specSection.style.display = 'none';
                        modalElements.spec.innerHTML = '';
                    }
                }

                if (modalElements.dependenciesSection) {
                    if (ticket.dependencies && ticket.dependencies.length > 0) {
                        modalElements.dependenciesSection.style.display = '';
                        modalElements.dependencies.innerHTML = `<ul>${ticket.dependencies.map(dep => {
                            // Check if dependency is a numeric ticket ID
                            const depId = parseInt(dep, 10);
                            if (!isNaN(depId)) {
                                return `<li><a href="#" class="dependency-link" data-ticket-id="${depId}" style="color: #a78bfa; text-decoration: none;">Ticket #${depId}</a></li>`;
                            }
                            return `<li>${escapeHtml(dep)}</li>`;
                        }).join('')}</ul>`;

                        // Add click handlers for dependency links
                        modalElements.dependencies.querySelectorAll('.dependency-link').forEach(link => {
                            link.addEventListener('click', (e) => {
                                e.preventDefault();
                                const depTicketId = link.dataset.ticketId;
                                // Try to find and open the dependent ticket
                                if (window.showTicketDetail && depTicketId) {
                                    window.showTicketDetail(depTicketId);
                                }
                            });
                        });
                    } else {
                        modalElements.dependenciesSection.style.display = 'none';
                        modalElements.dependencies.innerHTML = '';
                    }
                }

                if (modalElements.linearSection) {
                    if (ticket.linear_issue_id) {
                        modalElements.linearSection.style.display = '';
                        const parts = [];
                        if (ticket.linear_state) {
                            parts.push(`<p><strong>State:</strong> ${escapeHtml(ticket.linear_state)}</p>`);
                        }
                        if (ticket.linear_issue_url) {
                            parts.push(`<p><a href="${escapeHtml(ticket.linear_issue_url)}" target="_blank" rel="noopener" class="ticket-modal-link">View in Linear</a></p>`);
                        }
                        if (ticket.linear_synced_at) {
                            parts.push(`<p class="ticket-modal-subtext">Last synced: ${new Date(ticket.linear_synced_at).toLocaleString()}</p>`);
                        }
                        modalElements.linear.innerHTML = parts.join('') || '<p>No Linear metadata available.</p>';
                    } else {
                        modalElements.linearSection.style.display = 'none';
                        modalElements.linear.innerHTML = '';
                    }
                }

                if (modalElements.notesSection) {
                    if (ticket.notes && ticket.notes.trim()) {
                        modalElements.notesSection.style.display = '';
                        modalElements.notes.innerHTML = formatExecutionNotes(ticket.notes);
                    } else {
                        modalElements.notesSection.style.display = 'none';
                        modalElements.notes.innerHTML = '';
                    }
                }

                modalElements.container.scrollTop = 0;
                if (modalElements.description && modalElements.description.classList.contains('markdown-content')) {
                    modalElements.description.setAttribute('data-raw-content', ticket.description || '');
                }
            }

            function ensureModal() {
                if (!document.getElementById('ticket-modal-overlay')) {
                    const overlay = document.createElement('div');
                    overlay.id = 'ticket-modal-overlay';
                    overlay.className = 'ticket-modal-overlay';
                    overlay.setAttribute('aria-hidden', 'true');
                    overlay.innerHTML = `
                        <div class="ticket-modal" id="ticket-modal" role="dialog" aria-modal="true" aria-labelledby="ticket-modal-name" tabindex="-1">
                            <div class="ticket-modal-header">
                                <div class="ticket-modal-nav">
                                    <button type="button" class="ticket-modal-nav-btn" id="ticket-modal-prev" title="Previous ticket">
                                        <i class="fas fa-chevron-left"></i>
                                    </button>
                                    <button type="button" class="ticket-modal-nav-btn" id="ticket-modal-next" title="Next ticket">
                                        <i class="fas fa-chevron-right"></i>
                                    </button>
                                </div>
                                <div class="ticket-modal-header-actions">
                                    <div class="ticket-chip-group">
                                        <span class="ticket-chip ticket-status-chip" id="ticket-modal-status-chip"></span>
                                        <span class="ticket-chip ticket-complexity-chip" id="ticket-modal-complexity-chip"></span>
                                    </div>
                                    <button type="button" class="ticket-modal-close" id="ticket-modal-close" title="Close ticket details">
                                        <i class="fas fa-times"></i>
                                    </button>
                                </div>
                            </div>
                            <div class="ticket-modal-header-content">
                                <div class="ticket-modal-title-group">
                                    <p class="ticket-modal-context">Ticket overview</p>
                                    <h2 class="ticket-modal-name" id="ticket-modal-name"></h2>
                                    <p class="ticket-modal-subtitle" id="ticket-modal-subtitle"></p>
                                </div>
                                <div class="ticket-meta-inline" id="ticket-modal-summary">
                                    <div class="ticket-meta-inline-item">
                                        <span class="ticket-meta-inline-label">Assignee</span>
                                        <span class="ticket-meta-inline-value" id="ticket-modal-assigned"></span>
                                    </div>
                                    <div class="ticket-meta-inline-item">
                                        <span class="ticket-meta-inline-label">Worktree</span>
                                        <span class="ticket-meta-inline-value" id="ticket-modal-worktree"></span>
                                    </div>
                                    <div class="ticket-meta-inline-item">
                                        <span class="ticket-meta-inline-label">Priority</span>
                                        <span class="ticket-meta-inline-value" id="ticket-modal-priority-text"></span>
                                    </div>
                                </div>
                            </div>
                            <div class="ticket-modal-body">
                                <section class="ticket-modal-section">
                                    <header class="ticket-section-header">
                                        <div class="ticket-section-title">
                                            <i class="fas fa-align-left"></i>
                                            <h4>Description</h4>
                                        </div>
                                        <span class="ticket-section-label">Rich markdown</span>
                                    </header>
                                    <div id="ticket-modal-description" class="ticket-modal-description markdown-content"></div>
                                </section>
                                <section class="ticket-modal-section" id="ticket-modal-acceptance-section">
                                    <header class="ticket-section-header">
                                        <div class="ticket-section-title">
                                            <i class="fas fa-clipboard-check"></i>
                                            <h4>Acceptance Criteria</h4>
                                        </div>
                                        <span class="ticket-section-label">Delivery checklist</span>
                                    </header>
                                    <div id="ticket-modal-acceptance"></div>
                                </section>
                                <section class="ticket-modal-section" id="ticket-modal-details-section">
                                    <header class="ticket-section-header">
                                        <div class="ticket-section-title">
                                            <i class="fas fa-microchip"></i>
                                            <h4>Technical Details</h4>
                                        </div>
                                        <span class="ticket-section-label">Implementation notes</span>
                                    </header>
                                    <div id="ticket-modal-details"></div>
                                </section>
                                <section class="ticket-modal-section" id="ticket-modal-ui-section">
                                    <header class="ticket-section-header">
                                        <div class="ticket-section-title">
                                            <i class="fas fa-layer-group"></i>
                                            <h4>UI Requirements</h4>
                                        </div>
                                        <span class="ticket-section-label">Screens & flows</span>
                                    </header>
                                    <div id="ticket-modal-ui"></div>
                                </section>
                                <section class="ticket-modal-section" id="ticket-modal-spec-section">
                                    <header class="ticket-section-header">
                                        <div class="ticket-section-title">
                                            <i class="fas fa-project-diagram"></i>
                                            <h4>Component Specs</h4>
                                        </div>
                                        <span class="ticket-section-label">Interfaces & contracts</span>
                                    </header>
                                    <div id="ticket-modal-spec"></div>
                                </section>
                                <section class="ticket-modal-section" id="ticket-modal-dependencies-section">
                                    <header class="ticket-section-header">
                                        <div class="ticket-section-title">
                                            <i class="fas fa-link"></i>
                                            <h4>Dependencies</h4>
                                        </div>
                                        <span class="ticket-section-label">Prerequisites</span>
                                    </header>
                                    <div id="ticket-modal-dependencies"></div>
                                </section>
                                <section class="ticket-modal-section" id="ticket-modal-linear-section">
                                    <header class="ticket-section-header">
                                        <div class="ticket-section-title">
                                            <i class="fas fa-plug"></i>
                                            <h4>Linear Integration</h4>
                                        </div>
                                        <span class="ticket-section-label">Sync state</span>
                                    </header>
                                    <div id="ticket-modal-linear"></div>
                                </section>
                                <section class="ticket-modal-section" id="ticket-modal-notes-section">
                                    <header class="ticket-section-header">
                                        <div class="ticket-section-title">
                                            <i class="fas fa-clipboard-list"></i>
                                            <h4>Execution Notes</h4>
                                        </div>
                                        <span class="ticket-section-label">Build logs & progress</span>
                                    </header>
                                    <div id="ticket-modal-notes" class="ticket-execution-notes"></div>
                                </section>
                            </div>
                            <div class="ticket-modal-footer">
                                <button type="button" class="ticket-modal-secondary" id="ticket-modal-edit">
                                    <i class="fas fa-pen"></i> Edit ticket
                                </button>
                                <button type="button" class="ticket-modal-info" id="ticket-modal-logs" title="View execution logs">
                                    <i class="fas fa-terminal"></i> View Logs
                                </button>
                                <button type="button" class="ticket-modal-danger" id="ticket-modal-delete">
                                    <i class="fas fa-trash"></i> Delete
                                </button>
                                <button type="button" class="ticket-modal-primary" id="ticket-modal-execute">
                                    <i class="fas fa-play"></i> Execute (Build Now)
                                </button>
                            </div>
                        </div>
                    `;
                    document.body.appendChild(overlay);
                }

                cacheModalElements();

                if (!eventsBound && modalElements.overlay) {
                    eventsBound = true;

                    modalElements.overlay.addEventListener('click', function(event) {
                        if (event.target === modalElements.overlay) {
                            helpers.close();
                        }
                    });

                    if (modalElements.closeBtn) {
                        modalElements.closeBtn.addEventListener('click', function() {
                            helpers.close();
                        });
                    }

                    if (modalElements.prevBtn) {
                        modalElements.prevBtn.addEventListener('click', function() {
                            helpers.openAtIndex(modalState.index - 1);
                        });
                    }

                    if (modalElements.nextBtn) {
                        modalElements.nextBtn.addEventListener('click', function() {
                            helpers.openAtIndex(modalState.index + 1);
                        });
                    }

                    if (modalElements.editBtn) {
                        modalElements.editBtn.addEventListener('click', function() {
                            if (modalState.onEdit) {
                                modalState.onEdit(helpers.getCurrentTicket(), helpers);
                            }
                        });
                    }

                    if (modalElements.deleteBtn) {
                        modalElements.deleteBtn.addEventListener('click', function() {
                            if (!modalState.onDelete) {
                                return;
                            }
                            const result = modalState.onDelete(helpers.getCurrentTicket(), helpers);
                            if (result && typeof result.then === 'function') {
                                modalElements.deleteBtn.disabled = true;
                                result.finally(() => {
                                    modalElements.deleteBtn.disabled = false;
                                });
                            }
                        });
                    }

                    if (modalElements.executeBtn) {
                        modalElements.executeBtn.addEventListener('click', function() {
                            if (modalState.onExecute) {
                                modalState.onExecute(helpers.getCurrentTicket(), helpers);
                            }
                        });
                    }

                    if (modalElements.logsBtn) {
                        modalElements.logsBtn.addEventListener('click', function() {
                            const ticket = helpers.getCurrentTicket();
                            if (modalState.onViewLogs) {
                                modalState.onViewLogs(ticket, helpers);
                            } else {
                                console.warn('[TicketModal] No onViewLogs handler registered');
                            }
                        });
                    } else {
                        console.warn('[TicketModal] Logs button element not found');
                    }

                    document.addEventListener('keydown', function(event) {
                        if (!modalElements.overlay || !modalElements.overlay.classList.contains('active')) {
                            return;
                        }
                        if (event.key === 'Escape') {
                            helpers.close();
                        } else if (event.key === 'ArrowRight') {
                            helpers.openAtIndex(modalState.index + 1);
                        } else if (event.key === 'ArrowLeft') {
                            helpers.openAtIndex(modalState.index - 1);
                        }
                    });
                }

                updateActionVisibility();
                return modalElements;
            }

            const helpers = {
                escapeHtml,
                renderMarkdownContent,
                setProjectId(projectId) {
                    modalState.projectId = projectId;
                },
                setHandlers(handlers = {}) {
                    modalState.onEdit = handlers.onEdit || null;
                    modalState.onDelete = handlers.onDelete || null;
                    modalState.onExecute = handlers.onExecute || null;
                    modalState.onViewLogs = handlers.onViewLogs || null;
                    ensureModal();
                    updateActionVisibility();
                },
                ensure: ensureModal,
                getCurrentTicket() {
                    if (modalState.index < 0 || modalState.index >= modalState.list.length) {
                        return null;
                    }
                    return modalState.list[modalState.index];
                },
                open(list, index) {
                    // NEW: open the rich ticket DRAWER as a right-side sidebar (same view as
                    // the Tickets page) instead of the centered popup. Old modal code kept
                    // (commented) for reference / rollback.
                    var _t = Array.isArray(list) ? list[index] : null;
                    if (_t && _t.id) { self.openTicketSidebar(_t.id); return; }
                    // --- OLD POPUP (disabled) ---
                    // ensureModal();
                    // modalState.list = Array.isArray(list) ? list.slice() : [];
                    // this.openAtIndex(index);
                },
                openAtIndex(index) {
                    ensureModal();
                    if (index < 0 || index >= modalState.list.length) {
                        return;
                    }
                    modalState.index = index;
                    populateModal(this.getCurrentTicket());
                    updateNavigationControls();
                    if (modalElements.overlay) {
                        modalElements.overlay.classList.add('active');
                        modalElements.overlay.setAttribute('aria-hidden', 'false');
                    }
                    if (modalElements.container) {
                        modalElements.container.focus({ preventScroll: true });
                    }
                    document.body.classList.add('ticket-modal-open');
                },
                close() {
                    ensureModal();
                    if (modalElements.overlay) {
                        modalElements.overlay.classList.remove('active');
                        modalElements.overlay.setAttribute('aria-hidden', 'true');
                    }
                    document.body.classList.remove('ticket-modal-open');
                    modalState.index = -1;
                }
            };

            this._ticketModalElements = modalElements;
            this._ticketModalHelpers = helpers;
            return helpers;
        },
        
        /**
         * Load features from the API for the current project
         * @param {number} projectId - The ID of the current project
         */
        loadFeatures: function(projectId) {
            
            if (!projectId) {
                console.warn('[ArtifactsLoader] No project ID provided for loading features');
                return;
            }
            
            // Get features tab content element
            const featuresTab = document.getElementById('features');
            if (!featuresTab) {
                console.warn('[ArtifactsLoader] Features tab element not found');
                return;
            }
            
            // Show loading state
            featuresTab.innerHTML = '<div class="loading-state"><div class="spinner"></div><div>Loading features...</div></div>';
            
            // Fetch features from API
            const url = `/projects/${projectId}/api/features/`;
            
            fetch(url)
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`Network response was not ok: ${response.status} ${response.statusText}`);
                    }
                    return response.json();
                })
                .then(data => {
                    // Process features data
                    const features = data.features || [];
                    
                    if (features.length === 0) {
                        // Show empty state if no features found
                        featuresTab.innerHTML = `
                            <div class="empty-state">
                                <div class="empty-state-icon">
                                    <i class="fas fa-list-check"></i>
                                </div>
                                <div class="empty-state-text">
                                    No features defined yet.
                                </div>
                            </div>
                        `;
                        return;
                    }
                    
                    // Create features content
                    let featuresHtml = '<div class="features-list">';
                    
                    features.forEach(feature => {
                        const priorityClass = feature.priority.toLowerCase().replace(' ', '-');
                        
                        featuresHtml += `
                            <div class="feature-item">
                                <div class="feature-header">
                                    <h3 class="feature-name">${feature.name}</h3>
                                    <span class="feature-priority ${priorityClass}">${feature.priority}</span>
                                </div>
                                <div class="feature-description">${feature.description}</div>
                                <div class="feature-details markdown-content">
                                    ${typeof marked !== 'undefined' ? marked.parse(feature.details) : feature.details}
                                </div>
                            </div>
                        `;
                    });
                    
                    featuresHtml += '</div>';
                    featuresTab.innerHTML = featuresHtml;
                })
                .catch(error => {
                    console.error('Error fetching features:', error);
                    featuresTab.innerHTML = `
                        <div class="error-state">
                            <div class="error-state-icon">
                                <i class="fas fa-exclamation-triangle"></i>
                            </div>
                            <div class="error-state-text">
                                Error loading features. Please try again.
                            </div>
                        </div>
                    `;
                });
        },
        
        /**
         * Load personas from the API for the current project
         * @param {number} projectId - The ID of the current project
         */
        loadPersonas: function(projectId) {
            
            if (!projectId) {
                console.warn('[ArtifactsLoader] No project ID provided for loading personas');
                return;
            }
            
            // Get personas tab content element
            const personasTab = document.getElementById('personas');
            if (!personasTab) {
                console.warn('[ArtifactsLoader] Personas tab element not found');
                return;
            }
            
            // Show loading state
            personasTab.innerHTML = '<div class="loading-state"><div class="spinner"></div><div>Loading personas...</div></div>';
            
            // Fetch personas from API
            const url = `/projects/${projectId}/api/personas/`;
            
            fetch(url)
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`Network response was not ok: ${response.status} ${response.statusText}`);
                    }
                    return response.json();
                })
                .then(data => {
                    // Process personas data
                    const personas = data.personas || [];
                    
                    if (personas.length === 0) {
                        // Show empty state if no personas found
                        personasTab.innerHTML = `
                            <div class="empty-state">
                                <div class="empty-state-icon">
                                    <i class="fas fa-users"></i>
                                </div>
                                <div class="empty-state-text">
                                    No personas defined yet.
                                </div>
                            </div>
                        `;
                        return;
                    }
                    
                    // Create personas content
                    let personasHtml = '<div class="personas-list">';
                    
                    personas.forEach(persona => {
                        personasHtml += `
                            <div class="persona-item">
                                <div class="persona-header">
                                    <h3 class="persona-name">${persona.name}</h3>
                                    <span class="persona-role">${persona.role}</span>
                                </div>
                                <div class="persona-description markdown-content">
                                    ${typeof marked !== 'undefined' ? marked.parse(persona.description) : persona.description}
                                </div>
                            </div>
                        `;
                    });
                    
                    personasHtml += '</div>';
                    personasTab.innerHTML = personasHtml;
                })
                .catch(error => {
                    console.error('Error fetching personas:', error);
                    personasTab.innerHTML = `
                        <div class="error-state">
                            <div class="error-state-icon">
                                <i class="fas fa-exclamation-triangle"></i>
                            </div>
                            <div class="error-state-text">
                                Error loading personas. Please try again.
                            </div>
                        </div>
                    `;
                });
        },
        
        /**
         * Load PRD from the API for the current project
         * @param {number} projectId - The ID of the current project
         * @param {string} prdName - Optional PRD name to load (defaults to currently selected)
         */
        loadPRD: function(projectId, prdName = null) {
            
            if (!projectId) {
                console.warn('[ArtifactsLoader] No project ID provided for loading PRD');
                return;
            }
            
            // Check if we're currently streaming PRD content
            if (window.prdStreamingState && window.prdStreamingState.isStreaming) {
                return;
            }
            
            // Get PRD tab content element
            const prdTab = document.getElementById('prd');
            if (!prdTab) {
                console.warn('[ArtifactsLoader] PRD tab element not found');
                return;
            }
            
            // Get the existing elements
            const prdContainer = document.getElementById('prd-container');
            const emptyState = document.getElementById('prd-empty-state');
            const streamingContent = document.getElementById('prd-streaming-content');
            const streamingStatus = document.getElementById('prd-streaming-status');
            const prdSelector = document.getElementById('prd-selector');
            
            // Clear any existing content first
            if (streamingContent) {
                streamingContent.innerHTML = '';
            }
            
            // Hide both container and empty state initially
            if (prdContainer) prdContainer.style.display = 'none';
            if (emptyState) emptyState.style.display = 'none';
            
            // Show loading state using the existing streaming status element
            if (prdContainer && streamingStatus) {
                prdContainer.style.display = 'block';
                streamingStatus.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Loading PRDs...';
                streamingStatus.style.color = '#8b5cf6';
            }
            
            // First fetch the list of PRDs
            const listUrl = `/projects/${projectId}/api/prd?list=1`;
            
            fetch(listUrl)
                .then(response => response.json())
                .then(listData => {
                    const prds = listData.prds || [];
                    
                    // Update PRD selector
                    if (prdSelector) {
                        const selectorWrapper = document.querySelector('.prd-selector-wrapper');
                        const selectorButton = document.getElementById('prd-selector-button');
                        const selectorText = document.getElementById('prd-selector-text');
                        const selectorDropdown = document.getElementById('prd-selector-dropdown');
                        
                        if (prds.length > 1) {
                            // Show custom selector if there are multiple PRDs
                            if (selectorWrapper) selectorWrapper.style.display = 'block';
                            
                            // Update hidden select options
                            prdSelector.innerHTML = prds.map(prd => 
                                `<option value="${prd.name}">${prd.name}</option>`
                            ).join('');
                            
                            // Build custom dropdown options
                            if (selectorDropdown) {
                                selectorDropdown.innerHTML = prds.map(prd => 
                                    `<div class="prd-dropdown-option ${prd.name === prdName ? 'selected' : ''}" data-value="${prd.name}">
                                        <span class="prd-name">${prd.name}</span>
                                    </div>`
                                ).join('');
                            }
                            
                        } else {
                            // Hide selector if only one PRD
                            if (selectorWrapper) selectorWrapper.style.display = 'none';
                        }
                        
                        // Set the current PRD name
                        if (!prdName && prds.length > 0) {
                            prdName = prds[0].name;
                        }
                        if (prds.length > 0) {
                            prdSelector.value = prdName;
                            if (selectorText) selectorText.textContent = prdName;
                        }
                    }
                    
                    
                    // Now fetch the specific PRD content
                    const url = `/projects/${projectId}/api/prd?prd_name=${encodeURIComponent(prdName || 'Main PRD')}`;
                    
                    return fetch(url);
                })
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`Network response was not ok: ${response.status} ${response.statusText}`);
                    }
                    return response.json();
                })
                .then(data => {
                    // Process PRD data
                    const prdContent = data.content || '';
                    
                    if (!prdContent) {
                        // Show empty state if no PRD found
                        const emptyState = document.getElementById('prd-empty-state');
                        const prdContainer = document.getElementById('prd-container');
                        
                        if (emptyState) emptyState.style.display = 'block';
                        if (prdContainer) prdContainer.style.display = 'none';
                        return;
                    }
                    
                    // Use existing containers to display PRD content
                    const emptyState = document.getElementById('prd-empty-state');
                    const prdContainer = document.getElementById('prd-container');
                    const streamingContent = document.getElementById('prd-streaming-content');
                    const streamingStatus = document.getElementById('prd-streaming-status');
                    
                    if (emptyState) emptyState.style.display = 'none';
                    if (prdContainer) prdContainer.style.display = 'block';
                    
                    // Update status to show it's a loaded PRD
                    if (streamingStatus) {
                        streamingStatus.textContent = data.updated_at ? `Last updated: ${data.updated_at}` : 'Loaded from server';
                    }
                    
                    // Add action buttons to the prd-actions-container
                    const prdActionsContainer = document.querySelector('.prd-actions-container');
                    if (prdActionsContainer) {
                        // Get current PRD name
                        const currentPrdName = data.name || 'Main PRD';
                        
                        // Clear any existing content and add the action buttons
                        prdActionsContainer.innerHTML = `
                            <div class="prd-actions" style="display: flex; gap: 4px;">
                                <button class="artifact-read-btn" id="prd-read-btn" title="Read mode" style="padding: 4px 6px; background: transparent; border: none; color: #fff; cursor: pointer; transition: all 0.2s; opacity: 0.7;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.7'">
                                    <i class="fas fa-book-open"></i>
                                </button>
                                <button class="artifact-edit-btn" id="prd-edit-btn" data-project-id="${projectId}" title="Edit" style="padding: 4px 6px; background: transparent; border: none; color: #fff; cursor: pointer; transition: all 0.2s; opacity: 0.7;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.7'">
                                    <i class="fas fa-edit"></i>
                                </button>
                                <button class="artifact-copy-btn" id="prd-copy-btn" data-project-id="${projectId}" title="Copy" style="padding: 4px 6px; background: transparent; border: none; color: #fff; cursor: pointer; transition: all 0.2s; opacity: 0.7;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.7'">
                                    <i class="fas fa-copy"></i>
                                </button>
                                <button class="artifact-download-btn" id="prd-download-btn" data-project-id="${projectId}" title="Download PDF" style="padding: 4px 6px; background: transparent; border: none; color: #fff; cursor: pointer; transition: all 0.2s; opacity: 0.7;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.7'">
                                    <i class="fas fa-download"></i>
                                </button>
                                <button class="artifact-delete-btn" id="prd-delete-action-btn" data-project-id="${projectId}" data-prd-name="${currentPrdName}" title="Delete PRD" style="padding: 4px 6px; background: transparent; border: none; color: #fff; cursor: pointer; transition: all 0.2s; opacity: 0.7;" onmouseover="this.style.opacity='1'; this.style.color='#ef4444'" onmouseout="this.style.opacity='0.7'; this.style.color='#fff'">
                                    <i class="fas fa-trash"></i>
                                </button>
                                
                            </div>
                        `;
                    }
                    
                    // Render the PRD content
                    if (streamingContent) {
                        let parsedContent = prdContent;
                        
                        // Ensure marked is loaded and configured
                        if (typeof marked !== 'undefined') {
                            try {
                                // Configure marked if not already done
                                if (!window.markedConfigured) {
                                    marked.setOptions({
                                        gfm: true,          // Enable GitHub Flavored Markdown
                                        breaks: true,       // Add <br> on line breaks
                                        headerIds: true,    // Add IDs to headers
                                        mangle: false,      // Don't mangle header IDs
                                        tables: true,       // Enable table support
                                        smartLists: true,   // Improve behavior of lists
                                        xhtml: false        // Don't use XHTML compatible tags
                                    });
                                    window.markedConfigured = true;
                                }
                                
                                // Strip <lfg-file> wrapper tags before rendering
                                prdContent = prdContent.replace(/<lfg-file[^>]*>\n?/g, '').replace(/<\/lfg-file>\s*$/g, '');
                                parsedContent = marked.parse(prdContent);
                            } catch (e) {
                                console.error('[ArtifactsLoader] Error parsing PRD markdown:', e);
                                // Fallback to basic line break conversion
                                parsedContent = prdContent
                                    .replace(/##/g, '\n##')
                                    .replace(/\n/g, '<br>');
                            }
                        } else {
                            console.warn('[ArtifactsLoader] Marked.js not available for PRD, using fallback rendering');
                            // Basic fallback rendering
                            parsedContent = prdContent
                                .replace(/##/g, '\n##')
                                .replace(/\n/g, '<br>');
                        }
                        
                        streamingContent.innerHTML = parsedContent;
                    }
                    
                    // Clear streaming state since we're loading saved content
                    if (window.prdStreamingState) {
                        window.prdStreamingState.isStreaming = false;
                        window.prdStreamingState.fullContent = prdContent;
                    }
                    
                    // Read mode — the side panel is narrow and busy; this puts the
                    // document on the main screen with everything else dimmed out.
                    const readBtn = document.getElementById('prd-read-btn');
                    if (readBtn) {
                        readBtn.addEventListener('click', function() {
                            ArtifactsLoader.openReadMode(data.title || currentPrdName || 'Document');
                        });
                    }

                    // Add click event listener for the edit button
                    const editBtn = document.getElementById('prd-edit-btn');
                    if (editBtn) {
                        editBtn.addEventListener('click', function() {
                            ArtifactsEditor.enablePRDEdit(projectId, prdContent);
                        });
                    }
                    
                    // Add click event listener for the PDF download button
                    const downloadBtn = document.getElementById('prd-download-btn');
                    if (downloadBtn) {
                        downloadBtn.addEventListener('click', function() {
                            ArtifactsLoader.downloadFileAsPDF(projectId, data.title || 'Product Requirement Document', prdContent);
                        });
                    }
                    
                    // Add click event listener for the copy button
                    const copyBtn = document.getElementById('prd-copy-btn');
                    if (copyBtn) {
                        copyBtn.addEventListener('click', function() {
                            ArtifactsLoader.copyToClipboard(prdContent, 'PRD content');
                        });
                    }
                    
                    // Add click event listener for the delete button
                    const deleteActionBtn = document.getElementById('prd-delete-action-btn');
                    if (deleteActionBtn) {
                        deleteActionBtn.addEventListener('click', function() {
                            const prdNameToDelete = this.getAttribute('data-prd-name');
                            if (confirm(`Are you sure you want to delete the PRD "${prdNameToDelete}"?`)) {
                                // Delete the PRD
                                fetch(`/projects/${projectId}/api/prd?prd_name=${encodeURIComponent(prdNameToDelete)}`, {
                                    method: 'DELETE',
                                    headers: {
                                        'X-CSRFToken': getCsrfToken()
                                    }
                                })
                                .then(response => response.json())
                                .then(deleteData => {
                                    if (deleteData.success) {
                                        window.showToast(`PRD "${prdNameToDelete}" deleted successfully`, 'success');
                                        // Load Main PRD after deletion
                                        window.ArtifactsLoader.loadPRD(projectId, 'Main PRD');
                                    } else {
                                        window.showToast(`Error deleting PRD: ${deleteData.error || 'Unknown error'}`, 'error');
                                    }
                                })
                                .catch(error => {
                                    console.error('[ArtifactsLoader] Error deleting PRD:', error);
                                    window.showToast('Error deleting PRD', 'error');
                                });
                            }
                        });
                    }
                })
                .catch(error => {
                    console.error('Error fetching PRD:', error);
                    
                    // Hide container and show empty state with error
                    if (prdContainer) prdContainer.style.display = 'none';
                    if (emptyState) {
                        emptyState.style.display = 'block';
                        emptyState.innerHTML = `
                            <div class="error-state">
                                <div class="error-state-icon">
                                    <i class="fas fa-exclamation-triangle"></i>
                                </div>
                                <div class="error-state-text">
                                    Error loading PRD. Please try again.
                                </div>
                            </div>
                        `;
                    }
                });
        },
        
        
        
        
        /**
         * Unified document streaming function for PRD and Implementation
         * @param {string} contentChunk - The chunk of content to append
         * @param {boolean} isComplete - Whether this is the final chunk
         * @param {number} projectId - The ID of the current project
         * @param {string} documentType - Type of document ('prd' or 'implementation')
         * @param {string} documentName - Name of the document
         * @param {number} fileId - The file ID (optional, provided when document is saved)
         */
        streamDocumentContent: function(contentChunk, isComplete, projectId, documentType, documentName) {
            // Ensure filebrowser tab is active
            const filebrowserTab = document.querySelector('.tab-button[data-tab="filebrowser"]');
            const filebrowserPane = document.getElementById('filebrowser');
            if (filebrowserTab && !filebrowserTab.classList.contains('active')) {
                document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
                document.querySelectorAll('.tab-pane').forEach(pane => pane.classList.remove('active'));
                filebrowserTab.classList.add('active');
                if (filebrowserPane) filebrowserPane.classList.add('active');
            }
            
            // Initialize streaming state
            const stateKey = `${documentType}StreamingState`;

            // Empty content chunk = new streaming session starting — always reset
            // This handles the case where a previous generation was stopped and
            // isStreaming is still true with stale partial content.
            const isNewSession = !contentChunk;
            if (!window[stateKey] || isNewSession) {
                window[stateKey] = {
                    fullContent: '',
                    isStreaming: false,
                    projectId: projectId,
                    documentName: documentName,
                    documentType: documentType
                };
            }

            // Get or create streaming viewer
            const filebrowserViewer = document.getElementById('filebrowser-viewer');
            const filebrowserMain = document.getElementById('filebrowser-main');

            if (!filebrowserViewer || !filebrowserMain) {
                console.error('[ArtifactsLoader] File browser elements not found');
                return;
            }

            // Start streaming if not already started
            if (!window[stateKey].isStreaming) {
                window[stateKey].isStreaming = true;
                window[stateKey].fullContent = '';
                window[stateKey].projectId = projectId;
                
                // Switch to viewer mode
                filebrowserMain.style.display = 'none';
                filebrowserViewer.style.display = 'flex';
                
                // Set viewer title with edit button
                const viewerTitle = document.getElementById('viewer-title');
                if (viewerTitle) {
                    viewerTitle.innerHTML = `
                        <span id="viewer-title-text">Generating...</span>
                        <button id="viewer-title-edit" style="background: none; border: none; color: #9ca3af; cursor: pointer; margin-left: 8px; padding: 4px; opacity: 0.7;" title="Edit name" disabled>
                            <i class="fas fa-pencil" style="font-size: 12px;"></i>
                        </button>
                    `;
                }
                
                // Clear viewer content but keep the structure
                const viewerMarkdown = document.getElementById('viewer-markdown');
                if (viewerMarkdown) {
                    viewerMarkdown.innerHTML = '';
                }
                
                // Hide action buttons during streaming
                const viewerActions = document.querySelector('.viewer-actions');
                if (viewerActions) {
                    viewerActions.style.display = 'none';
                }
                
                // Show streaming status in metadata area
                const viewerMeta = document.getElementById('viewer-meta');
                if (viewerMeta) {
                    viewerMeta.innerHTML = `
                        <span style="color: #8b5cf6;"><i class="fas fa-circle-notch fa-spin"></i> Generating ${documentType}...</span>
                    `;
                    viewerMeta.style.display = 'flex';
                }
                
                // Make sure back button is visible
                const backButton = document.querySelector('.viewer-back');
                if (backButton) {
                    backButton.style.display = 'flex';
                }
                
                // Open artifacts panel if not already open
                if (window.ArtifactsPanel && !window.ArtifactsPanel.isOpen()) {
                    window.ArtifactsPanel.open();
                }
            }
            
            // Append content chunk
            if (contentChunk) {
                window[stateKey].fullContent += contentChunk;

                // Update viewer content
                const viewerMarkdown = document.getElementById('viewer-markdown');
                if (viewerMarkdown && typeof marked !== 'undefined') {
                    // Strip <lfg-file> wrapper tags that the AI model adds — they break markdown parsing
                    let contentToRender = window[stateKey].fullContent
                        .replace(/<lfg-file[^>]*>\n?/g, '')
                        .replace(/<\/lfg-file>\s*$/g, '');
                    const renderedHTML = marked.parse(contentToRender);
                    viewerMarkdown.innerHTML = renderedHTML;
                } else if (viewerMarkdown) {
                    console.warn('[StreamDoc] marked.js not loaded, using plaintext fallback');
                    // Fallback to plain text
                    viewerMarkdown.innerHTML = window[stateKey].fullContent
                        .replace(/\n/g, '<br>')
                        .replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;');
                }
                
                // Auto-scroll to show new content
                if (viewerMarkdown) {
                    // Use requestAnimationFrame to ensure DOM has updated before scrolling
                    // Use instant scroll (not smooth) during streaming for better UX
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => {
                            const before = viewerMarkdown.scrollTop;
                            const scrollHeight = viewerMarkdown.scrollHeight;
                            viewerMarkdown.scrollTop = scrollHeight;
                        });
                    });
                }
            }
            
            // Store streaming info for handleDocumentSaved to use later
            // This is crucial for the save notification to work properly
            window[`${documentType}StreamingInfo`] = {
                projectId: projectId,
                documentName: documentName,
                documentType: documentType,
                viewerTitle: `${documentType.toUpperCase()} - ${documentName}`
            };
        },
        
        /**
         * Handle save notification after document is saved
         */
        handleDocumentSaved: function(notification) {
            
            const documentType = notification.file_type || notification.notification_type;
            console.log('[ArtifactsLoader] Available streaming info keys:', Object.keys(window).filter(k => k.includes('StreamingInfo')));
            
            // Also check for all possible streaming info variations
            
            const streamingInfo = window[`${documentType}StreamingInfo`];
            
            if (!streamingInfo) {
                // Don't return, continue to load the file
            }
            
            // Clear the streaming info and state so next generation initializes fresh
            if (streamingInfo) {
                window[`${documentType}StreamingInfo`] = null;
            }
            const stateKey = `${documentType}StreamingState`;
            if (window[stateKey]) {
                window[stateKey].isStreaming = false;
            }
            
            // Get project ID and file ID
            // Priority: notification.project_id > streamingInfo.projectId > window.currentProjectId
            const projectId = notification.project_id || streamingInfo?.projectId || window.currentProjectId;
            const documentName = streamingInfo?.documentName || notification.file_name;
            const viewerTitle = streamingInfo?.viewerTitle || `${documentType.toUpperCase()} - ${documentName}`;
            const fileId = notification.file_id;
            
            console.log(`[ArtifactsLoader] Using project ID: ${projectId} (from: ${notification.project_id ? 'notification' : streamingInfo?.projectId ? 'streamingInfo' : 'window.currentProjectId'})`)
            
            if (!fileId) {
                console.error('[ArtifactsLoader] No file_id in save notification');
                return;
            }
            
            
            // Ensure the viewFileContent function is available globally
            if (window.viewFileContent) {
                // Add a small delay to ensure UI is ready after streaming completes
                setTimeout(() => {
                    window.viewFileContent(fileId, documentName);
                }, 100);
            } else {
                console.error('[ArtifactsLoader] viewFileContent function not available globally');
            }
            
        },
        
        
        /**
         * Save streamed document to the server
         */
        saveStreamedDocument: function(documentType, projectId) {
            const stateKey = `${documentType}StreamingState`;
            const state = window[stateKey];
            
            if (!state || !state.fullContent) {
                console.error('No content to save');
                return;
            }
            
            // Show saving indicator
            const viewerTitle = document.getElementById('viewer-title');
            if (viewerTitle) {
                viewerTitle.textContent = `${state.documentName} (Saving...)`;
            }
            
            // Create document via API
            const payload = {
                name: state.documentName,
                type: documentType,
                content: state.fullContent,
                project_id: projectId
            };
            
            fetch(`/projects/${projectId}/documents/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': getCsrfToken()
                },
                body: JSON.stringify(payload)
            })
            .then(response => response.json())
            .then(data => {
                if (data.success && data.file_id) {
                    window.showToast('Document saved successfully', 'success');
                    // Clear the streaming state
                    window[stateKey] = null;
                    
                    // Reload the file browser and open the saved document
                    this.loadFileBrowser(projectId, {
                        openFileId: data.file_id,
                        openFileName: state.documentName
                    });
                } else {
                    window.showToast('Error saving document', 'error');
                    if (viewerTitle) {
                        viewerTitle.textContent = state.documentName;
                    }
                }
            })
            .catch(error => {
                console.error('Error saving document:', error);
                window.showToast('Error saving document', 'error');
                if (viewerTitle) {
                    viewerTitle.textContent = state.documentName;
                }
            });
        },
        
        /**
         * Download streamed document
         */
        downloadStreamedDocument: function(documentType, documentName) {
            const stateKey = `${documentType}StreamingState`;
            const state = window[stateKey];
            
            if (!state || !state.fullContent) {
                console.error('No content to download');
                return;
            }
            
            // Create a blob and download
            const blob = new Blob([state.fullContent], { type: 'text/markdown' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${documentName}.md`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        },
        
        /**
         * Load implementation from the API for the current project
         * @param {number} projectId - The ID of the current project
         */
        loadImplementation: function(projectId) {
            
            if (!projectId) {
                console.warn('[ArtifactsLoader] No project ID provided for loading implementation');
                return;
            }
            
            // Get implementation tab content element
            const implementationTab = document.getElementById('implementation');
            if (!implementationTab) {
                console.warn('[ArtifactsLoader] Implementation tab element not found');
                return;
            }
            
            // Show loading state
            implementationTab.innerHTML = '<div class="loading-state"><div class="spinner"></div><div>Loading implementation...</div></div>';
            
            // Fetch implementation from API
            const url = `/projects/${projectId}/api/implementation/`;
            
            fetch(url)
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`Network response was not ok: ${response.status} ${response.statusText}`);
                    }
                    return response.json();
                })
                .then(data => {
                    // Process implementation data
                    const implementationContent = data.content || '';
                    
                    if (!implementationContent) {
                        // Show empty state if no implementation found
                        implementationTab.innerHTML = `
                            <div class="empty-state">
                                <div class="empty-state-icon">
                                    <i class="fas fa-code"></i>
                                </div>
                                <div class="empty-state-text">
                                    No implementation plan available yet.
                                </div>
                            </div>
                        `;
                        return;
                    }
                    
                    // Render implementation content with markdown
                    implementationTab.innerHTML = `
                        <div class="implementation-container">
                            <div class="implementation-header">
                                <h2>${data.title || 'Implementation Plan'}</h2>
                                <div class="implementation-meta" style="display: flex; justify-content: space-between; align-items: center;">
                                    <span>${data.updated_at ? `Last updated: ${data.updated_at}` : ''}</span>
                                    <div class="implementation-actions" style="display: flex; gap: 4px;">
                                        <button class="artifact-edit-btn" id="implementation-edit-btn" data-project-id="${projectId}" title="Edit" style="padding: 4px 6px; background: transparent; border: none; color: #fff; cursor: pointer; transition: all 0.2s; opacity: 0.7;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.7'">
                                            <i class="fas fa-edit"></i>
                                        </button>
                                        <button class="artifact-copy-btn" id="implementation-copy-btn" data-project-id="${projectId}" title="Copy" style="padding: 4px 6px; background: transparent; border: none; color: #fff; cursor: pointer; transition: all 0.2s; opacity: 0.7;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.7'">
                                            <i class="fas fa-copy"></i>
                                        </button>
                                        <button class="artifact-delete-btn" id="implementation-delete-btn" data-project-id="${projectId}" title="Delete Implementation" style="padding: 4px 6px; background: transparent; border: none; color: #fff; cursor: pointer; transition: all 0.2s; opacity: 0.7;" onmouseover="this.style.opacity='1'; this.style.color='#ef4444'" onmouseout="this.style.opacity='0.7'; this.style.color='#fff'">
                                            <i class="fas fa-trash"></i>
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <div class="implementation-content markdown-content">
                                ${typeof marked !== 'undefined' ? marked.parse(implementationContent) : implementationContent}
                            </div>
                        </div>
                    `;
                    
                    // Add click event listener for the edit button
                    const editBtn = document.getElementById('implementation-edit-btn');
                    if (editBtn) {
                        editBtn.addEventListener('click', function() {
                            ArtifactsEditor.enableImplementationEdit(projectId, implementationContent);
                        });
                    }
                    
                    // Add click event listener for the copy button
                    const copyBtn = document.getElementById('implementation-copy-btn');
                    if (copyBtn) {
                        copyBtn.addEventListener('click', function() {
                            ArtifactsLoader.copyToClipboard(implementationContent, 'Implementation plan');
                        });
                    }
                    
                    // Add click event listener for the delete button
                    const deleteBtn = document.getElementById('implementation-delete-btn');
                    if (deleteBtn) {
                        deleteBtn.addEventListener('click', function() {
                            if (confirm('Are you sure you want to delete the implementation plan?')) {
                                // Delete the implementation
                                fetch(`/projects/${projectId}/api/implementation/`, {
                                    method: 'DELETE',
                                    headers: {
                                        'X-CSRFToken': getCsrfToken()
                                    }
                                })
                                .then(response => response.json())
                                .then(deleteData => {
                                    if (deleteData.success) {
                                        window.showToast('Implementation plan deleted successfully', 'success');
                                        // Show empty state
                                        implementationTab.innerHTML = `
                                            <div class="empty-state" id="implementation-empty-state">
                                                <div class="empty-state-icon">
                                                    <i class="fas fa-code"></i>
                                                </div>
                                                <div class="empty-state-text">
                                                    No implementation plan available yet.
                                                </div>
                                            </div>
                                        `;
                                    } else {
                                        window.showToast(`Error deleting implementation: ${deleteData.error || 'Unknown error'}`, 'error');
                                    }
                                })
                                .catch(error => {
                                    console.error('[ArtifactsLoader] Error deleting implementation:', error);
                                    window.showToast('Error deleting implementation plan', 'error');
                                });
                            }
                        });
                    }
                })
                .catch(error => {
                    console.error('Error fetching implementation:', error);
                    implementationTab.innerHTML = `
                        <div class="error-state">
                            <div class="error-state-icon">
                                <i class="fas fa-exclamation-triangle"></i>
                            </div>
                            <div class="error-state-text">
                                Error loading implementation. Please try again.
                            </div>
                        </div>
                    `;
                });
        },
        
        /**
         * Load tickets from the API for the current project
         * @param {number} projectId - The ID of the current project
         */
        loadTickets: function(projectId, append = false) {

            if (!projectId) {
                console.warn('[ArtifactsLoader] No project ID provided for loading tickets');
                return;
            }

            const ticketsTab = document.getElementById('tickets');
            if (!ticketsTab) {
                console.warn('[ArtifactsLoader] Tickets tab element not found');
                return;
            }

            const modalHelpers = this.getTicketModalHelpers();
            modalHelpers.setProjectId(projectId);

            const getCsrfToken = () => {
                if (typeof getCookie === 'function') {
                    return getCookie('csrftoken');
                }
                if (typeof window.getCookie === 'function') {
                    return window.getCookie('csrftoken');
                }
                return '';
            };

            const deleteTicket = (ticket) => {
                if (!ticket) {
                    console.warn('[ArtifactsLoader] Attempted to delete an unknown ticket');
                    return Promise.resolve(false);
                }

                if (!confirm(`Are you sure you want to delete the ticket "${ticket.name}"?`)) {
                    return Promise.resolve(false);
                }

                return fetch(`/projects/${projectId}/api/checklist/${ticket.id}/delete/`, {
                    method: 'DELETE',
                    headers: {
                        'X-CSRFToken': getCsrfToken()
                    }
                })
                .then(response => {
                    if (!response.ok) {
                        throw new Error('Failed to delete ticket');
                    }
                    return response.json().catch(() => ({}));
                })
                .then(() => {
                    window.showToast('Ticket deleted successfully', 'success');
                    ArtifactsLoader.loadTickets(projectId);
                    return true;
                })
                .catch(error => {
                    console.error('Error deleting ticket:', error);
                    window.showToast('Error deleting ticket', 'error');
                    return false;
                });
            };

            ticketsTab.innerHTML = '<div class="loading-state"><div class="spinner"></div><div>Loading tickets...</div></div>';

            const previous = append && this._ticketPage?.projectId === projectId ? this._ticketPage : null;
            const url = `/projects/${projectId}/api/checklist/?limit=20&offset=${previous?.nextOffset || 0}`;

            fetch(url)
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`Network response was not ok: ${response.status} ${response.statusText}`);
                    }
                    return response.json();
                })
                .then(data => {
                    const tickets = Array.from(new Map([...(previous?.tickets || []), ...(data.tickets || [])].map(ticket => [ticket.id,ticket])).values());
                    this._ticketPage = {projectId,tickets,nextOffset:data.nextOffset};

                    if (tickets.length === 0) {
                        ticketsTab.innerHTML = `
                            <div class="empty-state">
                                <div class="empty-state-icon">
                                    <i class="fas fa-ticket"></i>
                                </div>
                                <div class="empty-state-text">
                                    No tickets created yet.
                                </div>
                            </div>
                        `;
                        modalHelpers.setHandlers();
                        return;
                    }

                    const priorities = [...new Set(tickets.map(ticket => ticket.priority || 'Medium'))].sort();

                    ticketsTab.innerHTML = `
                        <div class="tickets-container">
                            <div class="ticket-filters">
                                <div class="filter-options">
                                    <div class="filter-group">
                                        <select id="priority-filter" class="priority-filter-dropdown">
                                            <option value="all">All Priorities</option>
                                            ${priorities.map(priority => `<option value="${priority}">${priority}</option>`).join('')}
                                        </select>
                                        <button id="clear-filters" class="clear-filters-btn" title="Clear filters">
                                            <i class="fas fa-times"></i>
                                        </button>
                                        <button id="sync-linear" class="sync-linear-btn" title="Sync with Linear">
                                            <i class="fas fa-sync"></i> Sync with Linear
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <div class="tickets-content" id="tickets-content"></div>
                        </div>
                    `;

                    const ticketsContent = document.getElementById('tickets-content');
                    const priorityFilter = document.getElementById('priority-filter');
                    const clearFiltersBtn = document.getElementById('clear-filters');
                    const syncLinearBtn = document.getElementById('sync-linear');

                    modalHelpers.ensure();
                    modalHelpers.setHandlers({
                        onEdit: (ticket) => {
                            modalHelpers.close();
                            if (typeof window.editChecklistItem === 'function' && ticket) {
                                window.editChecklistItem(ticket.id);
                            }
                        },
                        onDelete: (ticket) => deleteTicket(ticket).then((removed) => {
                            if (removed) {
                                modalHelpers.close();
                            }
                            return removed;
                        }),
                        onExecute: (ticket) => {
                            if (ticket) {
                                ArtifactsLoader.executeTicket(ticket.id);
                            }
                        },
                        onViewLogs: (ticket) => {
                            if (ticket) {
                                ArtifactsLoader.showTicketLogs(ticket.id);
                            }
                        }
                    });

                    const renderTickets = (filterPriority = 'all') => {
                        let filteredTickets = [...tickets];
                        if (filterPriority !== 'all') {
                            filteredTickets = filteredTickets.filter(ticket => (ticket.priority || 'Medium') === filterPriority);
                        }

                        let html = '<div class="tickets-by-status">';

                        if (filteredTickets.length === 0) {
                            html += `
                                <div class="no-results">
                                    <div class="empty-state-icon">
                                        <i class="fas fa-filter"></i>
                                    </div>
                                    <div class="empty-state-text">
                                        No tickets match your filter criteria.
                                    </div>
                                </div>
                            `;
                        } else {
                            filteredTickets.forEach(ticket => {
                                const priorityLevel = (ticket.priority || 'Medium').toLowerCase();
                                const priorityClass = `${priorityLevel}-priority`;
                                const status = ticket.status || 'open';
                                const isHighlighted = filterPriority !== 'all' && (ticket.priority || 'Medium') === filterPriority;

                                let summary = ticket.description || '';
                                const descriptionLimit = 300;
                                if (summary.length > descriptionLimit) {
                                    const lastSpaceIndex = summary.lastIndexOf(' ', descriptionLimit);
                                    const truncateIndex = lastSpaceIndex > 0 ? lastSpaceIndex : descriptionLimit;
                                    summary = `${summary.substring(0, truncateIndex)}...`;
                                }
                                summary = modalHelpers.escapeHtml(summary).replace(/\n/g, '<br>');

                                html += `
                                    <div class="ticket-card" data-ticket-id="${ticket.id}" data-priority="${ticket.priority || 'Medium'}">
                                        <div class="card-header ${status}">
                                            <h4 class="card-title">${modalHelpers.escapeHtml(ticket.name || 'Untitled Ticket')}</h4>
                                        </div>
                                        <div class="card-body">
                                            <div class="card-description">${summary}</div>
                                            <div class="card-meta">
                                                <div class="card-tags">
                                                    <span class="priority-tag ${priorityClass} ${isHighlighted ? 'filter-active' : ''}">
                                                        <i class="fas fa-flag"></i> ${modalHelpers.escapeHtml(ticket.priority || 'Medium')} Priority
                                                    </span>
                                                    <span class="status-tag status-${status}">
                                                        ${status.replace('_', ' ').charAt(0).toUpperCase() + status.replace('_', ' ').slice(1)}
                                                    </span>
                                                    ${ticket.linear_issue_id ? `
                                                    <span class="linear-sync-tag" title="Synced with Linear">
                                                        <svg viewBox="0 0 32 32" width="14" height="14" fill="currentColor">
                                                            <path d="M2.66675 2.66699H29.3334V7.46732H2.66675V2.66699Z"/>
                                                            <path d="M2.66675 9.86719H29.3334V14.6675H2.66675V9.86719Z"/>
                                                            <path d="M2.66675 17.0674H29.3334V21.8677H2.66675V17.0674Z"/>
                                                            <path d="M2.66675 24.2676H17.0668V29.0679H2.66675V24.2676Z"/>
                                                        </svg>
                                                        Synced
                                                    </span>
                                                    ` : ''}
                                                </div>
                                                <a href="/projects/${encodeURIComponent(projectId)}/tickets/${encodeURIComponent(ticket.id)}/diff" target="_blank" rel="noopener" class="view-details-btn" onclick="event.stopPropagation()" title="Open ticket code in a new window">&lt;/&gt; ↗</a>
                                                <button class="view-details-btn" data-index="${filteredTickets.indexOf(ticket)}" title="View details">
                                                    <i class="fas fa-info-circle"></i>
                                                </button>
                                                <button class="delete-ticket-btn" data-ticket-id="${ticket.id}" title="Delete ticket">
                                                    <i class="fas fa-trash"></i>
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                `;
                            });
                        }

                        html += '</div>';
                        ticketsContent.innerHTML = html;

                        const detailButtons = ticketsContent.querySelectorAll('button.view-details-btn');
                        detailButtons.forEach((button, index) => {
                            button.addEventListener('click', function(event) {
                                event.stopPropagation();
                                modalHelpers.open(filteredTickets, index);
                            });
                        });

                        const deleteButtons = ticketsContent.querySelectorAll('.delete-ticket-btn');
                        deleteButtons.forEach(button => {
                            button.addEventListener('click', function(event) {
                                event.stopPropagation();
                                const ticketId = parseInt(this.getAttribute('data-ticket-id'), 10);
                                const ticket = tickets.find(t => t.id === ticketId);
                                deleteTicket(ticket);
                            });
                        });
                    };

                    if (priorityFilter) {
                        priorityFilter.addEventListener('change', function() {
                            renderTickets(this.value);
                        });
                    }

                    if (clearFiltersBtn) {
                        clearFiltersBtn.addEventListener('click', function() {
                            if (priorityFilter) {
                                priorityFilter.value = 'all';
                            }
                            renderTickets('all');
                        });
                    }

                    if (syncLinearBtn) {
                        syncLinearBtn.addEventListener('click', function() {
                            if (!data.linear_sync_enabled) {
                                window.showToast('Linear sync is not enabled for this project. Please go to project settings to configure Linear integration.', 'error');
                                return;
                            }

                            const button = this;
                            button.disabled = true;
                            button.innerHTML = '<i class="fas fa-sync fa-spin"></i> Syncing...';

                            fetch(`/projects/${projectId}/api/linear/sync/`, {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                    'X-CSRFToken': getCsrfToken()
                                }
                            })
                            .then(response => response.json())
                            .then(syncData => {
                                if (syncData.success) {
                                    window.showToast(syncData.message || 'Tickets synced successfully!', 'success');
                                    ArtifactsLoader.loadTickets(projectId);
                                } else {
                                    if (syncData.error && syncData.error.includes('API key not configured')) {
                                        window.showToast('Linear API key not configured. Please go to Integrations to add your Linear API key.', 'error');
                                    } else if (syncData.error && syncData.error.includes('team ID not set')) {
                                        window.showToast('Linear team ID not set. Please go to project settings to configure Linear integration.', 'error');
                                    } else {
                                        window.showToast(syncData.error || 'Failed to sync tickets', 'error');
                                    }
                                    button.disabled = false;
                                    button.innerHTML = '<i class="fas fa-sync"></i> Sync with Linear';
                                }
                            })
                            .catch(error => {
                                console.error('Error syncing with Linear:', error);
                                window.showToast('Error syncing with Linear', 'error');
                                button.disabled = false;
                                button.innerHTML = '<i class="fas fa-sync"></i> Sync with Linear';
                            });
                        });
                    }

                    renderTickets();
                    if (data.hasMore) {
                        const more = document.createElement('button'); more.type = 'button'; more.className = 'btn btn-secondary';
                        more.textContent = `Load 20 more (${tickets.length} loaded; filters apply to loaded tickets)`;
                        more.onclick = () => { more.disabled = true; this.loadTickets(projectId, true); };
                        ticketsTab.prepend(more);
                    }
                })
                .catch(error => {
                    console.error('Error fetching tickets:', error);
                    ticketsTab.innerHTML = `
                        <div class="error-state">
                            <div class="error-state-icon">
                                <i class="fas fa-exclamation-triangle"></i>
                            </div>
                            <div class="error-state-text">
                                Error loading tickets. Please try again.
                            </div>
                        </div>
                    `;
                });
        },
        
        closeTicketModal: function() {
            const helpers = this.getTicketModalHelpers();
            helpers.close();
        },
        
        /**
         * Load design schema from the API for the current project
         * @param {number} projectId - The ID of the current project
         */
        loadDesignSchema: function(projectId) {
            
            if (!projectId) {
                console.warn('[ArtifactsLoader] No project ID provided for loading design schema');
                return;
            }
            
            // Get design schema tab content element
            const designTab = document.getElementById('design');
            if (!designTab) {
                console.warn('[ArtifactsLoader] Design tab element not found');
                return;
            }
            
            // Show loading state
            designTab.innerHTML = '<div class="loading-state"><div class="spinner"></div><div>Loading design schema...</div></div>';
            
            // Fetch design schema from API
            const url = `/projects/${projectId}/api/design-schema/`;
            
            fetch(url)
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`Network response was not ok: ${response.status} ${response.statusText}`);
                    }
                    return response.json();
                })
                .then(data => {
                    // Process design schema data
                    const designSchemaContent = data.content || '';
                    
                    if (!designSchemaContent) {
                        // Show empty state if no design schema found
                        designTab.innerHTML = `
                            <div class="empty-state">
                                <div class="empty-state-icon">
                                    <i class="fas fa-file-alt"></i>
                                </div>
                                <div class="empty-state-text">
                                    No design schema available yet.
                                </div>
                            </div>
                        `;
                        return;
                    }
                    
                    // Render design schema content with markdown
                    designTab.innerHTML = `
                        <div class="design-schema-container">
                            <div class="design-schema-header">
                                <h2>${data.title || 'Design Schema'}</h2>
                                <div class="design-schema-meta">
                                    ${data.updated_at ? `<span>Last updated: ${data.updated_at}</span>` : ''}
                                </div>
                            </div>
                            <div class="design-schema-content markdown-content">
                                ${typeof marked !== 'undefined' ? marked.parse(designSchemaContent) : designSchemaContent}
                            </div>
                        </div>
                    `;
                })
                .catch(error => {
                    console.error('Error fetching design schema:', error);
                    designTab.innerHTML = `
                        <div class="error-state">
                            <div class="error-state-icon">
                                <i class="fas fa-exclamation-triangle"></i>
                            </div>
                            <div class="error-state-text">
                                Error loading design schema. Please try again.
                            </div>
                        </div>
                    `;
                });
        },
        
        /**
         * Load codebase explorer from the development module for the current project
         * @param {number} projectId - The ID of the current project
         */
        loadCodebase: function(projectId) {
            
            if (!projectId) {
                console.warn('[ArtifactsLoader] No project ID provided for loading codebase');
                return;
            }
            
            // Get codebase tab content element
            const codebaseTab = document.getElementById('codebase');
            if (!codebaseTab) {
                console.warn('[ArtifactsLoader] Codebase tab element not found');
                return;
            }
            
            // Get codebase UI elements
            const codebaseLoading = document.getElementById('codebase-loading');
            const codebaseEmpty = document.getElementById('codebase-empty');
            const codebaseFrameContainer = document.getElementById('codebase-frame-container');
            const codebaseIframe = document.getElementById('codebase-iframe');
            
            console.log('[ArtifactsLoader] UI Elements found:', {
                codebaseLoading: !!codebaseLoading,
                codebaseEmpty: !!codebaseEmpty,
                codebaseFrameContainer: !!codebaseFrameContainer,
                codebaseIframe: !!codebaseIframe
            });
            
            if (!codebaseLoading || !codebaseEmpty || !codebaseFrameContainer || !codebaseIframe) {
                console.warn('[ArtifactsLoader] Codebase UI elements not found');
                return;
            }
            
            // Show loading state
            codebaseLoading.style.display = 'block';
            codebaseEmpty.style.display = 'none';
            codebaseFrameContainer.style.display = 'none';
            
            // Get conversation ID using the helper function
            const conversationId = getCurrentConversationId();
            
            // Build the editor URL with appropriate parameters
            let editorUrl = `/development/editor/?project_id=${projectId}`;
            
            // Add conversation ID if available
            if (conversationId) {
                editorUrl += `&conversation_id=${conversationId}`;
            }
            
            
            // Set up iframe event handlers
            codebaseIframe.onload = function() {
                // Hide loading and show iframe when loaded
                codebaseLoading.style.display = 'none';
                codebaseFrameContainer.style.display = 'block';
            };
            
            codebaseIframe.onerror = function() {
                // Show error state if loading fails
                codebaseLoading.style.display = 'none';
                codebaseEmpty.style.display = 'block';
                codebaseEmpty.innerHTML = `
                    <div class="error-state">
                        <div class="error-state-icon">
                            <i class="fas fa-exclamation-triangle"></i>
                        </div>
                        <div class="error-state-text">
                            Error loading codebase explorer. Please try again.
                        </div>
                    </div>
                `;
                console.error('[ArtifactsLoader] Error loading codebase iframe');
            };
            
            // Set the iframe source to load the editor
            codebaseIframe.src = editorUrl;
        },
        
        /**
         * Render implementation content properly handling XML/HTML-like content
         * @param {string} content - The implementation content to render
         * @returns {string} The rendered HTML content
         */
        renderImplementationContent: function(content) {
            if (!content) return '';

            // Strip <lfg-file> wrapper tags the AI may have included
            content = content.replace(/<lfg-file[^>]*>\n?/g, '').replace(/<\/lfg-file>\s*$/g, '');

            // Check if content looks like XML/HTML (contains tags)
            if (content.includes('<') && content.includes('>')) {
                // If it looks like structured data, wrap it in a code block
                const escapedContent = content
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;')
                    .replace(/'/g, '&#39;');
                
                return `<pre><code>${escapedContent}</code></pre>`;
            }
            
            // Otherwise, render as markdown
            if (typeof marked !== 'undefined') {
                return marked.parse(content);
            }
            
            // Fallback to plain text with basic escaping
            return content.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        },
        
        /**
         * Load checklist items from the API for the current project
         * @param {number} projectId - The ID of the current project
         */
        loadChecklist: function(projectId, append = false) {
            if (!projectId) {
                console.warn('[ArtifactsLoader] No project ID provided for loading checklist');
                return;
            }
            
            // Get checklist tab content element
            const checklistTab = document.getElementById('checklist');
            if (!checklistTab) {
                console.warn('[ArtifactsLoader] Checklist tab element not found');
                return;
            }

            // The Task List bakes light/dark colors into an inline <style> (and some inline
            // element styles) at render time, so a theme toggle would leave stale, washed-out
            // colors until a hard refresh. Re-render when <html data-theme> changes. (No
            // loading flash on re-render — content is only swapped once the fetch resolves.)
            this._checklistProjectId = projectId;
            if (!this._checklistThemeObs) {
                const self = this;
                this._checklistThemeObs = new MutationObserver(() => {
                    const tab = document.getElementById('checklist');
                    if (tab && tab.querySelector('.checklist-wrapper') && self._checklistProjectId) {
                        self.loadChecklist(self._checklistProjectId);
                    }
                });
                this._checklistThemeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
            }

            // Show loading state — but NOT on a re-render (theme toggle) where content already
            // exists, so switching theme doesn't flash "Loading checklist…".
            if (!checklistTab.querySelector('.checklist-wrapper')) {
                checklistTab.innerHTML = '<div class="loading-state"><div class="spinner"></div><div>Loading checklist...</div></div>';
            }

            // Fetch checklist from API
            const previous = append && this._checklistPage?.projectId === projectId ? this._checklistPage : null;
            const offset = previous?.nextOffset || 0;
            const requestId = this._checklistRequestId = (this._checklistRequestId || 0) + 1;
            const checklistUrl = `/projects/${projectId}/api/checklist/?limit=20&offset=${offset}`;
            
            fetch(checklistUrl)
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`Network response was not ok: ${response.status} ${response.statusText}`);
                    }
                    return response.json();
                })
                .then(data => {
                    // Process checklist data
                    if (requestId !== this._checklistRequestId) return;
                    const checklist = Array.from(new Map([...(previous?.tickets || []), ...(data.tickets || [])].map(ticket => [ticket.id, ticket])).values());
                    this._checklistPage = {projectId, tickets:checklist, nextOffset:data.nextOffset};

                    const modalHelpers = this.getTicketModalHelpers();
                    modalHelpers.setProjectId(projectId);
                    
                    if (checklist.length === 0) {
                        // Show empty state if no checklist items found
                        checklistTab.innerHTML = `
                            <div class="checklist-empty-state">
                                <div class="empty-state-icon">
                                    <i class="fas fa-check-square"></i>
                                </div>
                                <div class="empty-state-text">
                                    No checklist items created yet.
                                </div>
                            </div>
                        `;
                        return;
                    }

                    // Extract unique statuses and roles for filter dropdowns
                    // Epics present on this project's tickets, for the epic selector.
                    const epicOptions = (() => {
                        const seen = new Map();
                        checklist.forEach(it => {
                            if (it.epic_id && !seen.has(it.epic_id)) {
                                seen.set(it.epic_id, {
                                    id: it.epic_id,
                                    createdAt: it.epic_created_at,
                                    label: (it.epic_key ? it.epic_key + ' · ' : '') + (it.epic_name || 'Epic'),
                                });
                            }
                        });
                        return [...seen.values()].sort((a, b) => (new Date(b.createdAt || 0) - new Date(a.createdAt || 0)) || b.label.localeCompare(a.label, undefined, {numeric:true}));
                    })();

                    const statuses = [...new Set(checklist.map(item => item.status || 'open'))].sort();
                    const roles = [...new Set(checklist.map(item => item.role || 'user'))].sort();

                    // Extract unique source documents (files) for filter
                    const sourceDocuments = checklist
                        .filter(item => item.source_document_id && item.source_document_name)
                        .reduce((acc, item) => {
                            if (!acc.find(d => d.id === item.source_document_id)) {
                                acc.push({ id: item.source_document_id, name: item.source_document_name });
                            }
                            return acc;
                        }, [])
                        .sort((a, b) => a.name.localeCompare(b.name));

                    // Check if there are any tickets with conversation associations
                    const hasConversationTickets = checklist.some(item => item.conversation_id);

                    // Get current conversation ID from page context (if available)
                    // Check multiple sources: window.conversationId, window.currentConversationId, or URL param
                    let currentConversationId = window.conversationId || window.currentConversationId || null;
                    if (!currentConversationId) {
                        const urlParams = new URLSearchParams(window.location.search);
                        currentConversationId = urlParams.get('conversation_id') || null;
                    }

                    // Create container with filters
                    // Check current theme for styling
                    const isLightTheme = document.documentElement.getAttribute('data-theme') === 'light';
                    const headerBtnBg = isLightTheme ? '#f1f5f9' : 'rgba(40, 40, 40, 0.8)';
                    const headerBtnColor = isLightTheme ? '#64748b' : '#888';
                    const headerBtnBorder = isLightTheme ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.08)';
                    const headerBtnHoverBg = isLightTheme ? '#e2e8f0' : 'rgba(60, 60, 60, 0.9)';
                    const dropdownBg = isLightTheme ? '#ffffff' : '#1e1e2e';
                    const dropdownBorder = isLightTheme ? '1px solid #e2e8f0' : '1px solid #313244';
                    const dropdownItemColor = isLightTheme ? '#374151' : '#cdd6f4';
                    const dropdownItemHoverBg = isLightTheme ? '#f1f5f9' : '#313244';
                    const dropdownDividerBg = isLightTheme ? '#e2e8f0' : '#313244';

                    let checklistHTML = `
                        <style>
                            /* Default: hide checkbox */
                            .checklist-wrapper .ticket-select-checkbox { display: none !important; }

                            /* Select mode: show checkbox, hide the ::before status indicator */
                            .checklist-wrapper[data-selection-mode="true"] .ticket-select-checkbox {
                                display: inline-block !important;
                                width: 14px;
                                height: 14px;
                                accent-color: #8b5cf6;
                                cursor: pointer;
                                flex-shrink: 0;
                            }
                            .checklist-wrapper[data-selection-mode="true"] .checklist-card::before { display: none !important; }

                            /* Checkbox positioning in selection mode */
                            .checklist-wrapper[data-selection-mode="true"] .checklist-card {
                                padding-left: 12px !important;
                            }
                            .checklist-wrapper[data-selection-mode="true"] .ticket-select-checkbox {
                                position: absolute !important;
                                left: 12px !important;
                                top: 50% !important;
                                transform: translateY(-50%) !important;
                            }
                            .checklist-wrapper[data-selection-mode="true"] .card-header {
                                margin-left: 24px !important;
                            }

                            /* ── Compact, Linear-style ticket rows ─────────────────────── */
                            .checklist-container { padding: 6px 8px 24px !important; gap: 0 !important; }
                            .checklist-card.lfg-row {
                                display: flex !important; align-items: center; gap: 10px;
                                min-height: 42px; padding: 8px 12px !important; margin: 1px 0 !important;
                                background: transparent !important; border: none !important;
                                border-bottom: none !important; /* no per-row divider — reads as a broken grid on dark */
                                border-radius: 8px !important; box-shadow: none !important; cursor: pointer;
                                animation: none !important; /* base .in-progress pulse fades rows — kill it */
                                transition: background .12s ease;
                            }
                            .checklist-card.lfg-row::before { display: none !important; }
                            .checklist-card.lfg-row:hover { background: ${isLightTheme ? '#f4f5f7' : 'rgba(255,255,255,0.06)'} !important; }
                            .lfg-row-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
                            .lfg-row .ticket-key { flex: none; margin: 0 !important; }
                            .checklist-card.lfg-row .lfg-row-title {
                                flex: 1 1 auto; min-width: 0; font-size: 13.5px; font-weight: 500; line-height: 1.35;
                                color: ${isLightTheme ? '#1f2430' : '#e8edf4'} !important; opacity: 1 !important;
                                white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
                            }
                            .checklist-card.lfg-row .priority-badge { flex: none; font-size: 9.5px !important; font-weight: 700 !important; letter-spacing: .04em; padding: 2px 7px !important; border-radius: 5px !important; margin: 0 !important; opacity: 1 !important; text-transform: uppercase !important; }
                            .lfg-row-actions { display: none; align-items: center; gap: 1px; flex: none; }
                            .lfg-row:hover .lfg-row-actions { display: inline-flex; }
                            .lfg-row .lfg-row-actions .action-btn { width: 26px; height: 26px; border-radius: 6px; border: none; background: transparent; color: ${isLightTheme ? '#98a2b3' : '#7d8797'}; cursor: pointer; font-size: 11px; display: inline-flex; align-items: center; justify-content: center; transition: all .12s; }
                            .lfg-row .lfg-row-actions .action-btn:hover { background: ${isLightTheme ? '#eceef1' : 'rgba(255,255,255,0.08)'}; color: ${isLightTheme ? '#4b5563' : '#cbd5e1'}; }
                            .lfg-row .lfg-row-actions .delete-checklist-btn:hover { color: ${isLightTheme ? '#dc2626' : '#f38ba8'}; }
                            .lfg-row .ticket-select-checkbox { flex: none; }

                            /* Date-created group headers */
                            .lfg-date-group {
                                display: flex; align-items: center; gap: 8px;
                                padding: 16px 12px 6px; font-size: 11px; font-weight: 600;
                                letter-spacing: .05em; text-transform: uppercase;
                                color: ${isLightTheme ? '#8a93a2' : '#79828f'};
                            }
                            .lfg-date-group:first-child { padding-top: 4px; }
                            .lfg-date-group .lfg-date-count {
                                font-weight: 600; font-size: 10.5px; letter-spacing: 0;
                                color: ${isLightTheme ? '#aab1bd' : '#5c6675'};
                                background: ${isLightTheme ? '#f1f2f4' : 'rgba(255,255,255,0.05)'};
                                padding: 1px 7px; border-radius: 999px;
                            }
                            .lfg-date-group::after { content: ''; flex: 1; height: 1px; background: ${isLightTheme ? '#edeff2' : 'rgba(255,255,255,0.05)'}; }
                            /* Epic group header. The name may be long, so it gets the
                               flexible space and truncates; everything else is fixed. */
                            .lfg-date-group.lfg-group-toggle { cursor: pointer; user-select: none; }
                            .lfg-group-name {
                                flex: 1 1 auto; min-width: 0;
                                overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
                            }
                            .lfg-date-group.lfg-group-toggle::after { display: none; }
                            .lfg-group-chevron {
                                flex: none; font-size: 9px; opacity: .55;
                                transition: transform .15s ease;
                            }
                            .lfg-date-group.is-collapsed .lfg-group-chevron { transform: rotate(-90deg); }
                            .lfg-epic-state {
                                flex: none; font-size: 9.5px; font-weight: 700; letter-spacing: .04em;
                                text-transform: uppercase; padding: 2px 7px; border-radius: 5px;
                            }
                            .lfg-epic-draft     { background: rgba(148,163,184,.18); color: ${isLightTheme ? '#64748b' : '#94a3b8'}; }
                            .lfg-epic-building  { background: rgba(59,130,246,.16);  color: ${isLightTheme ? '#2563eb' : '#60a5fa'}; }
                            .lfg-epic-in_review { background: rgba(168,85,247,.16);  color: ${isLightTheme ? '#7c3aed' : '#c084fc'}; }
                            .lfg-epic-approved  { background: rgba(34,197,94,.16);   color: ${isLightTheme ? '#16a34a' : '#4ade80'}; }
                            .lfg-epic-merged    { background: rgba(34,197,94,.22);   color: ${isLightTheme ? '#15803d' : '#22c55e'}; }
                            .lfg-epic-rejected  { background: rgba(239,68,68,.16);   color: ${isLightTheme ? '#dc2626' : '#f87171'}; }
                            .lfg-epic-branch-chip {
                                flex: 0 1 auto; min-width: 0; max-width: 16rem;
                                display: inline-flex; align-items: center; gap: 5px;
                                font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                                font-size: 10px; font-weight: 500;
                                text-transform: none; letter-spacing: 0;
                                color: ${isLightTheme ? '#8a93a2' : '#79828f'};
                                background: ${isLightTheme ? '#f1f2f4' : 'rgba(255,255,255,0.05)'};
                                border-radius: 5px; padding: 2px 7px;
                                overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
                            }
                            .lfg-epic-branch-chip i { font-size: 9px; opacity: .7; flex: none; }
                            .lfg-epic-info {
                                flex: none; background: none; border: none; padding: 2px 4px;
                                cursor: pointer; opacity: .55; line-height: 1;
                                color: ${isLightTheme ? '#8a93a2' : '#79828f'};
                            }
                            .lfg-epic-info:hover { opacity: 1; color: #8b5cf6; }

                            /* ── Prettier filter controls ──────────────────────────────── */
                            .checklist-filters { min-width: 0; }
                            .checklist-filters .filter-options { min-width: 0; }
                            .checklist-filters .filter-group {
                                display: flex; align-items: center; gap: 6px;
                                /* ONE line. Wrapping put "Group by epic" and a bare × on a
                                   second row, where they read as their own unexplained
                                   toolbar rather than as part of the filters. */
                                flex-wrap: nowrap; justify-content: flex-end; min-width: 0;
                                overflow-x: auto; scrollbar-width: none; -ms-overflow-style: none;
                            }
                            .checklist-filters .filter-group::-webkit-scrollbar { display: none; }
                            /* Grouping is not a filter — it changes the SHAPE of the list, not
                               what's in it. A divider says so. */
                            .checklist-filters .filter-sep {
                                width: 1px; height: 18px; flex: none; margin: 0 2px;
                                background: ${isLightTheme ? '#e4e7ec' : 'rgba(255,255,255,0.10)'};
                            }
                            /* A filter that's actually doing something looks like it. */
                            .checklist-filter-dropdown.is-active {
                                border-color: ${isLightTheme ? '#c4b5fd' : 'rgba(139,92,246,0.55)'} !important;
                                color: ${isLightTheme ? '#6d28d9' : '#c4b5fd'} !important;
                                background: ${isLightTheme ? '#f5f3ff' : 'rgba(139,92,246,0.12)'} !important;
                            }
                            .checklist-filters .clear-filters-btn[hidden] { display: none !important; }
                            /* Epic names are long; without a cap one title pushes the
                               row past the panel and adds a horizontal scrollbar. */
                            #epic-filter, #group-by-filter { max-width: 13rem !important; }
                            .checklist-filter-dropdown {
                                height: 30px !important; min-width: 0 !important; max-width: none !important; width: auto !important;
                                padding: 0 27px 0 11px !important; border-radius: 8px !important;
                                font-size: 12.5px !important; font-weight: 500 !important;
                                background-color: ${isLightTheme ? '#ffffff' : 'rgba(255,255,255,0.04)'} !important;
                                color: ${isLightTheme ? '#3a4250' : '#cbd5e1'} !important;
                                border: 1px solid ${isLightTheme ? '#e4e7ec' : 'rgba(255,255,255,0.09)'} !important;
                                background-image: url("data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2398a2b3' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E") !important;
                                background-repeat: no-repeat !important; background-position: right 9px center !important; background-size: 12px !important;
                                box-shadow: ${isLightTheme ? '0 1px 2px rgba(16,24,40,0.04)' : 'none'} !important;
                                transition: border-color .12s, background-color .12s !important;
                            }
                            .checklist-filter-dropdown:hover { border-color: ${isLightTheme ? '#d0d5dd' : 'rgba(255,255,255,0.17)'} !important; background-color: ${isLightTheme ? '#fcfcfd' : 'rgba(255,255,255,0.06)'} !important; }
                            .checklist-filter-dropdown:focus { outline: none !important; border-color: #7c3aed !important; box-shadow: 0 0 0 3px rgba(124,58,237,0.14) !important; }
                            .checklist-filters .clear-filters-btn {
                                width: 30px !important; height: 30px !important; border-radius: 8px !important;
                                background: ${isLightTheme ? '#ffffff' : 'rgba(255,255,255,0.04)'} !important;
                                border: 1px solid ${isLightTheme ? '#e4e7ec' : 'rgba(255,255,255,0.09)'} !important;
                                color: ${isLightTheme ? '#98a2b3' : '#8892a0'} !important; font-size: 11px !important;
                                box-shadow: ${isLightTheme ? '0 1px 2px rgba(16,24,40,0.04)' : 'none'} !important;
                            }
                            .checklist-filters .clear-filters-btn:hover { transform: none !important; color: ${isLightTheme ? '#dc2626' : '#f38ba8'} !important; border-color: ${isLightTheme ? '#fecaca' : '#5c3a3a'} !important; }
                            #checklist-actions-dropdown { width: 30px !important; height: 30px !important; border-radius: 8px !important; }
                        </style>
                        <div class="checklist-wrapper" data-selection-mode="false">
                            <div class="checklist-header" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 16px; background: transparent; border: none; flex-wrap: wrap; min-width: 0;">
                                <!-- Select All (hidden by default, shown in selection mode) -->
                                <div id="select-all-container" style="display: none; align-items: center; gap: 6px;">
                                    <input type="checkbox" id="select-all-tickets" class="ticket-checkbox" style="width: 16px; height: 16px; cursor: pointer; accent-color: #8b5cf6;">
                                    <label for="select-all-tickets" style="font-size: 12px; color: ${isLightTheme ? '#64748b' : '#888'}; cursor: pointer;">Select All</label>
                                </div>
                                <div id="header-spacer" style="flex: 1 1 0; min-width: 0;"></div>
                                <div style="display: flex; align-items: center;">
                                    <div class="checklist-filters" style="margin-right: 12px;">
                                        <div class="filter-options">
                                            <div class="filter-group">
                                                <select id="status-filter" class="checklist-filter-dropdown">
                                                    <option value="all">All Statuses</option>
                                                    ${statuses.map(status => `<option value="${status}">${status.replace('_', ' ').charAt(0).toUpperCase() + status.replace('_', ' ').slice(1)}</option>`).join('')}
                                                </select>
                                                <select id="role-filter" class="checklist-filter-dropdown">
                                                    <option value="all">All Assigned</option>
                                                    ${roles.map(role => `<option value="${role}">${role.charAt(0).toUpperCase() + role.slice(1)}</option>`).join('')}
                                                </select>
                                                ${sourceDocuments.length > 0 ? `
                                                <select id="file-filter" class="checklist-filter-dropdown">
                                                    <option value="all">All Files</option>
                                                    ${sourceDocuments.map(doc => `<option value="${doc.id}">${doc.name}</option>`).join('')}
                                                </select>
                                                ` : ''}
                                                ${currentConversationId ? `
                                                <select id="conversation-filter" class="checklist-filter-dropdown">
                                                    <option value="all">All Tickets</option>
                                                    <option value="current">This Chat Only</option>
                                                </select>
                                                ` : ''}
                                                <select id="epic-filter" class="checklist-filter-dropdown" title="Filter by epic">
                                                    <option value="all">All Epics</option>
                                                    ${epicOptions.map(e => `<option value="${e.id}">${e.label}</option>`).join('')}
                                                    <option value="__none__">No epic</option>
                                                </select>
                                                <span class="filter-sep"></span>
                                                <select id="group-by-filter" class="checklist-filter-dropdown" title="Group tickets by">
                                                    <option value="date">Group by date</option>
                                                    <option value="epic">Group by epic</option>
                                                </select>
                                                <button id="clear-checklist-filters" class="clear-filters-btn" title="Clear filters" hidden>
                                                    <i class="fas fa-times"></i>
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="dropdown" style="position: relative;">
                                        <button class="dropdown-toggle" id="checklist-actions-dropdown" style="background: ${headerBtnBg}; color: ${headerBtnColor}; border: ${headerBtnBorder}; width: 24px; height: 24px; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.15s ease; padding: 0;"
                                                onmouseover="this.style.background='${headerBtnHoverBg}'; this.style.color='#8b5cf6'; this.style.transform='scale(1.05)';"
                                                onmouseout="this.style.background='${headerBtnBg}'; this.style.color='${headerBtnColor}'; this.style.transform='scale(1)';">
                                            <i class="fas fa-ellipsis-v" style="font-size: 9px;"></i>
                                        </button>
                                        <div class="dropdown-menu" id="checklist-actions-menu" style="display: none; position: absolute; top: 100%; right: 0; background: ${dropdownBg}; border: ${dropdownBorder}; border-radius: 8px; min-width: 180px; box-shadow: 0 8px 16px rgba(0, 0, 0, ${isLightTheme ? '0.1' : '0.3'}); z-index: 1000; margin-top: 8px; overflow: hidden;">
                                            <button id="toggle-select-mode" class="dropdown-item" style="display: block; width: 100%; text-align: left; padding: 12px 16px; background: none; border: none; color: ${dropdownItemColor}; cursor: pointer; transition: all 0.2s; font-size: 14px;"
                                                    onmouseover="this.style.background='${dropdownItemHoverBg}'; this.style.color='${isLightTheme ? '#7c3aed' : '#b4befe'}';" onmouseout="this.style.background='none'; this.style.color='${dropdownItemColor}';">
                                                <i class="fas fa-check-square" style="margin-right: 10px; width: 14px; text-align: center; color: #8b5cf6;"></i> Select
                                            </button>
                                            <div style="height: 1px; background: ${dropdownDividerBg};"></div>
                                            <button id="sync-checklist-linear" class="dropdown-item" style="display: block; width: 100%; text-align: left; padding: 12px 16px; background: none; border: none; color: ${dropdownItemColor}; cursor: pointer; transition: all 0.2s; font-size: 14px;"
                                                    onmouseover="this.style.background='${dropdownItemHoverBg}'; this.style.color='${isLightTheme ? '#7c3aed' : '#b4befe'}';" onmouseout="this.style.background='none'; this.style.color='${dropdownItemColor}';">
                                                <i class="fas fa-sync" style="margin-right: 10px; width: 14px; text-align: center; color: #8b5cf6;"></i> Sync with Linear
                                            </button>
                                            <div style="height: 1px; background: ${dropdownDividerBg};"></div>
                                            <button id="delete-all-checklist" class="dropdown-item" style="display: block; width: 100%; text-align: left; padding: 12px 16px; background: none; border: none; color: ${isLightTheme ? '#dc2626' : '#f38ba8'}; cursor: pointer; transition: all 0.2s; font-size: 14px;"
                                                    onmouseover="this.style.background='${isLightTheme ? '#fef2f2' : '#313244'}'; this.style.color='${isLightTheme ? '#b91c1c' : '#eba0ac'}';" onmouseout="this.style.background='none'; this.style.color='${isLightTheme ? '#dc2626' : '#f38ba8'}';">
                                                <i class="fas fa-trash-alt" style="margin-right: 10px; width: 14px; text-align: center;"></i> Delete All
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <!-- Floating action bar for selected items (shown when items selected) -->
                            <div id="checklist-action-bar" class="checklist-action-bar" style="display: none; position: sticky; top: 0; z-index: 100; background: ${isLightTheme ? 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)' : 'linear-gradient(135deg, #1e1e2e 0%, #2a2a3e 100%)'}; border: 1px solid ${isLightTheme ? '#e2e8f0' : '#313244'}; border-radius: 8px; padding: 12px 16px; margin: 0 16px 12px 16px; box-shadow: 0 4px 12px rgba(0, 0, 0, ${isLightTheme ? '0.1' : '0.3'});">
                                <div style="display: flex; align-items: center; justify-content: space-between;">
                                    <span id="selected-count" style="font-size: 14px; color: ${isLightTheme ? '#374151' : '#cdd6f4'}; font-weight: 500;">
                                        <i class="fas fa-check-square" style="margin-right: 8px; color: #8b5cf6;"></i>
                                        <span id="selected-count-number">0</span> selected
                                    </span>
                                    <div style="display: flex; gap: 10px;">
                                        <button id="queue-selected-btn" class="action-bar-btn" style="display: flex; align-items: center; gap: 6px; padding: 8px 16px; background: linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%); color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 500; transition: all 0.2s ease;"
                                                onmouseover="this.style.transform='translateY(-1px)'; this.style.boxShadow='0 4px 12px rgba(139, 92, 246, 0.4)';"
                                                onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='none';">
                                            <i class="fas fa-play"></i> Queue for Build
                                        </button>
                                        <button id="epic-selected-btn" class="action-bar-btn" style="display: flex; align-items: center; gap: 6px; padding: 8px 16px; background: ${isLightTheme ? '#ede9fe' : '#2e2a3e'}; color: ${isLightTheme ? '#7c3aed' : '#c4b5fd'}; border: 1px solid ${isLightTheme ? '#ddd6fe' : '#413a5c'}; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 500; transition: all 0.2s ease;"
                                                onmouseover="this.style.background='${isLightTheme ? '#ddd6fe' : '#3a3450'}';"
                                                onmouseout="this.style.background='${isLightTheme ? '#ede9fe' : '#2e2a3e'}';">
                                            <i class="fas fa-layer-group"></i> Move to Epic
                                        </button>
                                        <button id="delete-selected-btn" class="action-bar-btn" style="display: flex; align-items: center; gap: 6px; padding: 8px 16px; background: ${isLightTheme ? '#fee2e2' : '#3d2a2a'}; color: ${isLightTheme ? '#dc2626' : '#f38ba8'}; border: 1px solid ${isLightTheme ? '#fecaca' : '#5c3a3a'}; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 500; transition: all 0.2s ease;"
                                                onmouseover="this.style.background='${isLightTheme ? '#fecaca' : '#4d3a3a'}';"
                                                onmouseout="this.style.background='${isLightTheme ? '#fee2e2' : '#3d2a2a'}';">
                                            <i class="fas fa-trash"></i> Delete
                                        </button>
                                        <button id="cancel-selection-btn" class="action-bar-btn" style="display: flex; align-items: center; gap: 6px; padding: 8px 12px; background: transparent; color: ${isLightTheme ? '#64748b' : '#888'}; border: 1px solid ${isLightTheme ? '#e2e8f0' : '#313244'}; border-radius: 6px; cursor: pointer; font-size: 13px; transition: all 0.2s ease;"
                                                onmouseover="this.style.background='${isLightTheme ? '#f1f5f9' : '#313244'}';"
                                                onmouseout="this.style.background='transparent';">
                                            <i class="fas fa-times"></i> Cancel
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <div class="checklist-container" id="checklist-content">
                                <!-- Checklist items will be loaded here -->
                            </div>
                        </div>
                    `;

                    checklistTab.innerHTML = checklistHTML;
                    window.TicketMap?.mount(projectId, checklistTab);
                    if (data.hasMore) {
                        const paging = document.createElement('div');
                        paging.style.cssText = 'padding:12px;display:flex;align-items:center;gap:12px;color:var(--text-secondary);font-size:12px';
                        const hint = document.createElement('span');
                        hint.textContent = `${checklist.length} tickets loaded. Filters apply to loaded tickets.`;
                        const more = document.createElement('button');
                        more.type = 'button'; more.className = 'btn btn-secondary'; more.textContent = 'Load 20 more';
                        more.onclick = () => { more.disabled = true; more.textContent = 'Loading…'; this.loadChecklist(projectId, true); };
                        paging.append(hint, more); checklistTab.prepend(paging);
                    }

                    // Get filter elements and content container
                    const checklistContent = document.getElementById('checklist-content');
                    const statusFilter = document.getElementById('status-filter');
                    const roleFilter = document.getElementById('role-filter');
                    const fileFilter = document.getElementById('file-filter');
                    const conversationFilter = document.getElementById('conversation-filter');
                    const clearFiltersBtn = document.getElementById('clear-checklist-filters');
                    const epicFilter = document.getElementById('epic-filter');
                    const groupByFilter = document.getElementById('group-by-filter');
                    // Grouping choice sticks per project — you pick "by epic" once and
                    // the board keeps showing delivery units on every visit.
                    // Keep the chrome honest: highlight the filters that are narrowing the
                    // list, and only offer "clear" when something needs clearing. Grouping is
                    // deliberately excluded — clearing filters shouldn't reshape the board.
                    const syncFilterChrome = () => {
                        const picks = [statusFilter, roleFilter, fileFilter, conversationFilter, epicFilter];
                        let active = 0;
                        picks.forEach((sel) => {
                            if (!sel) return;
                            const on = sel.value && sel.value !== 'all';
                            sel.classList.toggle('is-active', !!on);
                            if (on) active++;
                        });
                        if (clearFiltersBtn) clearFiltersBtn.hidden = active === 0;
                    };
                    [statusFilter, roleFilter, fileFilter, conversationFilter, epicFilter].forEach((sel) => {
                        if (sel) sel.addEventListener('change', syncFilterChrome);
                    });
                    if (clearFiltersBtn) clearFiltersBtn.addEventListener('click', () => setTimeout(syncFilterChrome, 0));
                    syncFilterChrome();

                    const groupByKey = 'lfgTicketGroupBy:' + projectId;
                    window.__lfgTicketGroupBy = localStorage.getItem(groupByKey) || 'date';
                    if (groupByFilter) groupByFilter.value = window.__lfgTicketGroupBy;

                    const deleteChecklistItem = (item) => {
                        if (!item) {
                            console.warn('[ArtifactsLoader] Attempted to delete an unknown checklist item');
                            return Promise.resolve(false);
                        }

                        if (!confirm(`Are you sure you want to delete "${item.name}"?`)) {
                            return Promise.resolve(false);
                        }

                        return fetch(`/projects/${projectId}/api/checklist/${item.id}/delete/`, {
                            method: 'DELETE',
                            headers: {
                                'X-CSRFToken': getCsrfToken()
                            }
                        })
                        .then(response => {
                            if (!response.ok) {
                                throw new Error('Failed to delete item');
                            }
                            return response.json();
                        })
                        .then(data => {
                            if (data.success) {
                                window.showToast('Item deleted successfully', 'success');
                                ArtifactsLoader.loadChecklist(projectId);
                                return true;
                            }
                            window.showToast(data.error || 'Failed to delete item', 'error');
                            return false;
                        })
                        .catch(error => {
                            console.error('Error deleting item:', error);
                            window.showToast('Error deleting item', 'error');
                            return false;
                        });
                    };

                    modalHelpers.setHandlers({
                        onEdit: (item) => {
                            modalHelpers.close();
                            if (item && typeof window.editChecklistItem === 'function') {
                                window.editChecklistItem(item.id);
                            }
                        },
                        onDelete: (item) => deleteChecklistItem(item).then(removed => {
                            if (removed) {
                                modalHelpers.close();
                            }
                            return removed;
                        }),
                        onExecute: (item) => {
                            if (item) {
                                ArtifactsLoader.executeTicket(item.id);
                            }
                        },
                        onViewLogs: (item) => {
                            if (item) {
                                ArtifactsLoader.showTicketLogs(item.id);
                            }
                        }
                    });

                    // Function to render checklist items based on filters
                    const renderChecklist = (filterStatus = 'all', filterRole = 'all', filterFile = 'all', filterConversation = 'all', filterEpic = 'all') => {
                        let filteredChecklist = [...checklist];

                        // Apply epic filter — "__none__" is the backlog of tickets not
                        // yet folded into any delivery unit.
                        if (filterEpic === '__none__') {
                            filteredChecklist = filteredChecklist.filter(item => !item.epic_id);
                        } else if (filterEpic !== 'all') {
                            filteredChecklist = filteredChecklist.filter(item => item.epic_id === filterEpic);
                        }

                        // Apply status filter
                        if (filterStatus !== 'all') {
                            filteredChecklist = filteredChecklist.filter(item =>
                                (item.status || 'open') === filterStatus
                            );
                        }

                        // Apply role filter
                        if (filterRole !== 'all') {
                            filteredChecklist = filteredChecklist.filter(item =>
                                (item.role || 'user') === filterRole
                            );
                        }

                        // Apply file filter
                        if (filterFile !== 'all') {
                            filteredChecklist = filteredChecklist.filter(item =>
                                item.source_document_id && item.source_document_id.toString() === filterFile
                            );
                        }

                        // Apply conversation filter
                        if (filterConversation === 'current' && currentConversationId) {
                            filteredChecklist = filteredChecklist.filter(item =>
                                item.conversation_id && item.conversation_id.toString() === currentConversationId.toString()
                            );
                        }

                        if (filteredChecklist.length === 0) {
                            checklistContent.innerHTML = `
                                <div class="no-results">
                                    <div class="empty-state-icon">
                                        <i class="fas fa-filter"></i>
                                    </div>
                                    <div class="empty-state-text">
                                        No checklist items match your filter criteria.
                                    </div>
                                </div>
                            `;
                            return;
                        }

                        // Compact rows grouped by created-date bucket (Linear-style).
                        const lfgBucket = (ts) => {
                            const d = new Date(ts); if (isNaN(d)) return 'Undated';
                            const sod = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
                            const days = Math.round((sod(new Date()) - sod(d)) / 86400000);
                            if (days <= 0) return 'Today';
                            if (days === 1) return 'Yesterday';
                            if (days < 7) return 'Earlier this week';
                            if (days < 30) return 'Earlier this month';
                            return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
                        };
                        const lfgStatusColor = (s) => {
                            s = (s || 'open').toLowerCase();
                            if (/(done|complete|closed|merged)/.test(s)) return '#22c55e';
                            if (/(progress|building|active|running)/.test(s)) return '#3b82f6';
                            if (/review/.test(s)) return '#a855f7';
                            if (/(block|fail)/.test(s)) return '#ef4444';
                            return isLightTheme ? '#cbd0d8' : '#5b6472';
                        };
                        // Group by DATE (when the ticket appeared) or by EPIC (which
                        // delivery unit it belongs to). Epic grouping is what makes a
                        // feature reviewable as one thing instead of a date smear.
                        const lfgGroupBy = window.__lfgTicketGroupBy || 'date';
                        const lfgEpicLabel = (it) =>
                            it.epic_name ? (it.epic_key ? it.epic_key + ' · ' + it.epic_name : it.epic_name)
                                         : 'No epic';
                        const lfgKeyOf = (it) => lfgGroupBy === 'epic' ? lfgEpicLabel(it) : lfgBucket(it.created_at);
                        /** Start-of-day for the created date — the value the date groups order by. */
                        const lfgDayOf = (it) => {
                            const d = new Date(it.created_at);
                            if (isNaN(d)) return 0;                     // undated sinks to the bottom
                            return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
                        };

                        // Most recently COMPLETED first — the work you just finished is what
                        // you want to look at. Tickets that have never been built have no
                        // completion time and keep their existing order BELOW the finished
                        // ones (they're the queue, not the results).
                        const lfgDoneAt = (it) => { const d = it.completed_at ? new Date(it.completed_at).getTime() : 0; return isNaN(d) ? 0 : d; };
                        const lfgByCompletion = (a, b) => lfgDoneAt(b) - lfgDoneAt(a);
                        // ANYTHING RUNNING SORTS FIRST, everywhere. A ticket being built is the
                        // one row you keep coming back to look at, and it was landing wherever
                        // its completion date happened to put it — usually the bottom, since it
                        // has no completion date yet.
                        const lfgLive = (it) => {
                            const st = String(it.status || '').toLowerCase();
                            const q = String(it.queue_status || '').toLowerCase();
                            if (it.agentBusy || st === 'in_progress' || st === 'building' || q === 'running') return 0;
                            if (q === 'queued' || q === 'pending') return 1;
                            return 2;
                        };
                        const lfgByLive = (a, b) => lfgLive(a) - lfgLive(b);
                        const lfgSorted = [...filteredChecklist].sort((a, b) => {
                            if (lfgGroupBy === 'epic') {
                                const ae = lfgEpicLabel(a), be = lfgEpicLabel(b);
                                // Ungrouped tickets sink to the bottom — they're the
                                // backlog of work still to be folded into an epic.
                                if (ae !== be) {
                                    if (ae === 'No epic') return 1;
                                    if (be === 'No epic') return -1;
                                    return (new Date(b.epic_created_at || 0) - new Date(a.epic_created_at || 0)) || be.localeCompare(ae, undefined, {numeric:true});
                                }
                                // Within an epic: what's running now, then newest completion,
                                // then build order for whatever hasn't been built yet.
                                return lfgByLive(a, b) || lfgByCompletion(a, b) || (new Date(a.created_at) - new Date(b.created_at));
                            }
                            // Date grouping: the BUCKET decides the order first, newest day at
                            // the top. Sorting purely by completion put today's unbuilt ticket
                            // below every finished one, so the TODAY header landed at the
                            // bottom of the list.
                            return lfgDayOf(b) - lfgDayOf(a)
                                || lfgByLive(a, b)
                                || lfgByCompletion(a, b)
                                || (new Date(b.created_at) - new Date(a.created_at));
                        });
                        const lfgCounts = {};
                        lfgSorted.forEach(it => { const bk = lfgKeyOf(it); lfgCounts[bk] = (lfgCounts[bk] || 0) + 1; });
                        let itemsHTML = '';
                        let lfgCurBucket = null;
                        let lfgCurGid = '';

                        lfgSorted.forEach(item => {
                            const bk = lfgKeyOf(item);
                            if (bk !== lfgCurBucket) {
                                lfgCurBucket = bk;
                                const st = (lfgGroupBy === 'epic' && item.epic_status)
                                    ? `<span class="lfg-epic-state lfg-epic-${item.epic_status}">${item.epic_status.replace('_', ' ')}</span>` : '';
                                // Epic groups collapse, and carry an (i) that opens the
                                // whole delivery unit — goal, docs and tickets together.
                                const isEpicGroup = lfgGroupBy === 'epic' && item.epic_id;
                                const gid = 'g' + String(bk).replace(/[^a-zA-Z0-9]/g, '');
                                const chevron = lfgGroupBy === 'epic'
                                    ? `<i class="fas fa-chevron-down lfg-group-chevron"></i>` : '';
                                const info = isEpicGroup
                                    ? `<button class="lfg-epic-info" data-epic-id="${item.epic_id}" title="Open epic details">
                                           <i class="fas fa-circle-info"></i>
                                       </button>` : '';
                                const branch = (isEpicGroup && item.epic_branch)
                                    ? `<span class="lfg-epic-branch-chip" title="Anchor branch — every ticket in this epic is cut from here and merged back into it"><i class="fas fa-code-branch"></i>${modalHelpers.escapeHtml(item.epic_branch)}</span>`
                                    : '';
                                // Close the previous group's body before opening the next.
                                if (lfgCurGid) itemsHTML += `</div>`;
                                itemsHTML += `<div class="lfg-date-group${lfgGroupBy === 'epic' ? ' lfg-group-toggle' : ''}" data-epic-drop="${isEpicGroup ? item.epic_id : ''}" data-group="${gid}">`
                                    + chevron
                                    + `<span class="lfg-group-name">${modalHelpers.escapeHtml(bk)}</span>`
                                    + st
                                    + branch
                                    + `<span class="lfg-date-count">${lfgCounts[bk]}</span>`
                                    + info
                                    + `</div>`
                                    // Rows live INSIDE a container. Collapsing used to set
                                    // display:none on each row individually, so any later
                                    // re-render of a row (a live status update) brought it back
                                    // while the header kept its collapsed chevron — a group that
                                    // showed ▶ with all its tickets still listed.
                                    + `<div class="lfg-group-body" data-group-body="${gid}">`;
                                lfgCurGid = gid;
                            }
                            const statusClass = item.status ? item.status.toLowerCase().replace(' ', '-') : 'open';
                            const priorityClass = item.priority ? item.priority.toLowerCase() : 'medium';
                            
                            // Check if this item matches active filters for highlighting
                            const isStatusHighlighted = filterStatus !== 'all' && (item.status || 'open') === filterStatus;
                            const isRoleHighlighted = filterRole !== 'all' && (item.role || 'user') === filterRole;
                            
                            // Extract dependencies if available
                            let dependenciesHtml = '';
                            if (item.dependencies && item.dependencies.length > 0) {
                                dependenciesHtml = `
                                    <div class="card-dependencies">
                                        <span class="dependencies-label"><i class="fas fa-link"></i> Dependencies:</span>
                                        ${item.dependencies.map(dep => {
                                            const depId = parseInt(dep, 10);
                                            if (!isNaN(depId)) {
                                                return `<span class="dependency-tag">Ticket #${depId}</span>`;
                                            }
                                            return `<span class="dependency-tag">${modalHelpers.escapeHtml(dep)}</span>`;
                                        }).join('')}
                                    </div>
                                `;
                            }
                            
                            // Extract details if available
                            let detailsPreview = '';
                            if (item.details && Object.keys(item.details).length > 0) {
                                // Show a preview of details
                                const detailKeys = Object.keys(item.details);
                                const previewKeys = detailKeys.slice(0, 2);
                                detailsPreview = `
                                    <div class="card-details-preview">
                                        ${previewKeys.map(key => {
                                            const value = item.details[key];
                                            const safeKey = modalHelpers.escapeHtml(key);
                                            if (Array.isArray(value) && value.length > 0) {
                                                return `<span class="detail-item"><i class="fas fa-info-circle"></i> ${safeKey}: ${value.length} items</span>`;
                                            } else if (typeof value === 'object' && value !== null) {
                                                return `<span class="detail-item"><i class="fas fa-info-circle"></i> ${safeKey}: ${Object.keys(value).length} properties</span>`;
                                            } else if (value) {
                                                return `<span class="detail-item"><i class="fas fa-info-circle"></i> ${safeKey}</span>`;
                                            }
                                            return '';
                                        }).filter(Boolean).join('')}
                                        ${detailKeys.length > 2 ? `<span class="more-details">+${detailKeys.length - 2} more...</span>` : ''}
                                    </div>
                                `;
                            }
                            
                            const lfgKey = item.ticketKey || item.ticket_key || '';
                            const lfgBuilding = item.agentBusy === true || /in_progress|building/i.test(item.status || '') || /queued|executing|building|running/i.test(item.queue_status || item.queueStatus || '');
                            const lfgMarker = lfgBuilding
                                ? `<i class="fas fa-spinner fa-spin" title="${item.agentBusy ? 'Agent working…' : 'Building…'}" style="color:#3b82f6;font-size:10px;flex:none;width:8px;text-align:center;"></i>`
                                : `<span class="lfg-row-dot" style="background:${lfgStatusColor(item.status)};" title="${modalHelpers.escapeHtml(item.status || 'open')}"></span>`;
                            const lfgBuildChip = lfgBuilding ? `<span style="flex:none;font-size:9.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:2px 7px;border-radius:5px;background:rgba(59,130,246,0.15);color:#60a5fa;">${item.agentBusy ? 'Working' : 'Building'}</span>` : '';
                            itemsHTML += `
                                <div class="checklist-card ${statusClass} lfg-row" data-id="${item.id}" data-in-group="${lfgCurGid}">
                                    <input type="checkbox" class="ticket-select-checkbox" data-ticket-id="${item.id}" style="display: none; width: 14px; height: 14px; accent-color: #8b5cf6; cursor: pointer;" onclick="event.stopPropagation();">
                                    ${lfgMarker}
                                    ${lfgKey ? `<span class="ticket-key" style="display:inline-block;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:700;color:#8b5cf6;background:rgba(139,92,246,0.12);border:1px solid rgba(139,92,246,0.25);border-radius:5px;padding:1px 6px;">${modalHelpers.escapeHtml(lfgKey)}</span>` : ''}
                                    <span class="lfg-row-title" title="${modalHelpers.escapeHtml(item.name || 'Untitled Item')}">${modalHelpers.escapeHtml(item.name || 'Untitled Item')}</span>
                                    ${lfgBuildChip}
                                    <span class="priority-badge ${priorityClass} ${isStatusHighlighted ? 'filter-active' : ''}">${modalHelpers.escapeHtml(item.priority || 'Medium')}</span>
                                </div>
                            `;
                        });
                        
                        if (lfgCurGid) itemsHTML += `</div>`; // close the final group body
                        checklistContent.innerHTML = itemsHTML;

                        // ── Collapsible epic groups ──────────────────────────
                        // Collapse state is remembered per epic, so opening the tab
                        // doesn't re-expand everything you deliberately folded away.
                        const collapsedKey = 'lfgEpicCollapsed:' + projectId;
                        let collapsed = {};
                        try { collapsed = JSON.parse(localStorage.getItem(collapsedKey) || '{}'); } catch (e) {}

                        const applyCollapse = (gid, isCollapsed) => {
                            const hdr = checklistContent.querySelector(`.lfg-date-group[data-group="${gid}"]`);
                            if (hdr) hdr.classList.toggle('is-collapsed', isCollapsed);
                            // Hide the ONE container, not N rows — the chevron and the rows can
                            // no longer disagree.
                            const bodyEl = checklistContent.querySelector(`.lfg-group-body[data-group-body="${gid}"]`);
                            if (bodyEl) bodyEl.style.display = isCollapsed ? 'none' : '';
                        };

                        checklistContent.querySelectorAll('.lfg-group-toggle').forEach(hdr => {
                            const gid = hdr.getAttribute('data-group');
                            if (collapsed[gid]) applyCollapse(gid, true);
                            hdr.addEventListener('click', function(e) {
                                // The (i) opens the epic; it must not also fold the group.
                                if (e.target.closest('.lfg-epic-info')) return;
                                const nowCollapsed = !hdr.classList.contains('is-collapsed');
                                applyCollapse(gid, nowCollapsed);
                                collapsed[gid] = nowCollapsed;
                                try { localStorage.setItem(collapsedKey, JSON.stringify(collapsed)); } catch (e2) {}
                            });
                        });

                        checklistContent.querySelectorAll('.lfg-epic-info').forEach(btn => {
                            btn.addEventListener('click', function(e) {
                                e.stopPropagation();
                                openEpicDetail(projectId, this.getAttribute('data-epic-id'));
                            });
                        });

                        // Reattach event listeners after rendering
                        attachChecklistDetailListeners(filteredChecklist);

                        const deleteButtons = checklistContent.querySelectorAll('.delete-checklist-btn');
                        deleteButtons.forEach(button => {
                            button.addEventListener('click', function(e) {
                                e.stopPropagation();
                                const itemId = parseInt(this.getAttribute('data-item-id'), 10);
                                const item = checklist.find(i => i.id === itemId);
                                deleteChecklistItem(item);
                            });
                        });
                    };

                    // Function to attach event listeners for checklist detail view
                    const attachChecklistDetailListeners = (currentItems) => {
                        const checklistCards = checklistContent.querySelectorAll('.checklist-card');
                        const viewDetailsButtons = checklistContent.querySelectorAll('.view-details-btn');

                        checklistCards.forEach((card) => {
                            card.addEventListener('click', function(e) {
                                if (e.target.closest('.action-btn') || e.target.closest('.ticket-select-checkbox')) {
                                    return;
                                }
                                // In selection mode, a row click toggles its checkbox instead of opening.
                                const wrap = document.querySelector('.checklist-wrapper');
                                if (wrap && wrap.getAttribute('data-selection-mode') === 'true') {
                                    const cb = card.querySelector('.ticket-select-checkbox');
                                    if (cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event('change', { bubbles: true })); }
                                    return;
                                }
                                const id = card.getAttribute('data-id');
                                const item = checklist.find(x => String(x.id) === String(id));
                                // Open the SAME left-panel ticket view as "Chat with ticket" — now with the
                                // ticket's fields — instead of the right-side drawer (one consistent view).
                                if (item && window.TicketAgentChat && window.TicketAgentChat.open) {
                                    window.TicketAgentChat.open(String(item.id), item.ticketKey || item.ticket_key || '', item.name || '', {
                                        description: item.description || '',
                                        status: item.status || 'open',
                                        priority: item.priority || 'Medium',
                                        createdAt: item.created_at,
                                        updatedAt: item.updated_at,
                                        attachments: item.attachments || [],
                                    });
                                } else {
                                    const idx = currentItems ? currentItems.findIndex(x => String(x.id) === String(id)) : -1;
                                    if (idx >= 0) modalHelpers.open(currentItems, idx);
                                }
                            });
                        });

                        viewDetailsButtons.forEach((button) => {
                            button.addEventListener('click', function(e) {
                                e.stopPropagation();
                                const card = this.closest('.checklist-card');
                                if (!card) {
                                    return;
                                }
                                const cardIndex = Array.from(checklistCards).indexOf(card);
                                if (cardIndex >= 0) {
                                    modalHelpers.open(currentItems, cardIndex);
                                }
                            });
                        });

                        // Multi-select functionality
                        const wrapper = document.querySelector('.checklist-wrapper');
                        const actionBar = document.getElementById('checklist-action-bar');
                        const selectedCountEl = document.getElementById('selected-count-number');
                        const selectAllCheckbox = document.getElementById('select-all-tickets');
                        const selectAllContainer = document.getElementById('select-all-container');
                        const toggleSelectModeBtn = document.getElementById('toggle-select-mode');
                        const ticketCheckboxes = checklistContent.querySelectorAll('.ticket-select-checkbox');

                        let selectionMode = false;

                        const setSelectionMode = (enabled) => {
                            selectionMode = enabled;
                            wrapper.setAttribute('data-selection-mode', enabled ? 'true' : 'false');

                            // Show/hide select all container
                            if (selectAllContainer) {
                                selectAllContainer.style.display = enabled ? 'flex' : 'none';
                            }

                            // Toggle checkbox visibility (status circle hidden via CSS ::before selector)
                            const checkboxes = checklistContent.querySelectorAll('.ticket-select-checkbox');

                            checkboxes.forEach(checkbox => {
                                checkbox.style.display = enabled ? 'inline-block' : 'none';
                                if (!enabled) {
                                    checkbox.checked = false;
                                }
                            });

                            // Reset select all checkbox
                            if (selectAllCheckbox) {
                                selectAllCheckbox.checked = false;
                                selectAllCheckbox.indeterminate = false;
                            }

                            // Update toggle button text in dropdown
                            if (toggleSelectModeBtn) {
                                if (enabled) {
                                    toggleSelectModeBtn.innerHTML = '<i class="fas fa-times" style="margin-right: 10px; width: 14px; text-align: center; color: #8b5cf6;"></i> Cancel Selection';
                                } else {
                                    toggleSelectModeBtn.innerHTML = '<i class="fas fa-check-square" style="margin-right: 10px; width: 14px; text-align: center; color: #8b5cf6;"></i> Select';
                                }
                            }

                            // Hide action bar when exiting selection mode
                            if (!enabled && actionBar) {
                                actionBar.style.display = 'none';
                            }
                        };

                        const updateActionBar = () => {
                            if (!selectionMode) return;

                            const selectedCheckboxes = checklistContent.querySelectorAll('.ticket-select-checkbox:checked');
                            const count = selectedCheckboxes.length;

                            if (count > 0) {
                                actionBar.style.display = 'block';
                                selectedCountEl.textContent = count;
                            } else {
                                actionBar.style.display = 'none';
                            }

                            // Update select all checkbox state
                            if (selectAllCheckbox) {
                                selectAllCheckbox.checked = count > 0 && count === ticketCheckboxes.length;
                                selectAllCheckbox.indeterminate = count > 0 && count < ticketCheckboxes.length;
                            }
                        };

                        // Toggle selection mode button (in dropdown menu)
                        if (toggleSelectModeBtn) {
                            toggleSelectModeBtn.addEventListener('click', function() {
                                // Close the dropdown menu
                                const dropdownMenu = document.getElementById('checklist-actions-menu');
                                if (dropdownMenu) {
                                    dropdownMenu.style.display = 'none';
                                }
                                setSelectionMode(!selectionMode);
                            });
                        }

                        // Individual checkbox listeners
                        ticketCheckboxes.forEach(checkbox => {
                            checkbox.addEventListener('change', updateActionBar);
                        });

                        // Select all checkbox listener
                        if (selectAllCheckbox) {
                            selectAllCheckbox.addEventListener('change', function() {
                                ticketCheckboxes.forEach(checkbox => {
                                    checkbox.checked = this.checked;
                                });
                                updateActionBar();
                            });
                        }

                        // Cancel selection button (in action bar)
                        const cancelSelectionBtn = document.getElementById('cancel-selection-btn');
                        if (cancelSelectionBtn) {
                            cancelSelectionBtn.addEventListener('click', function() {
                                setSelectionMode(false);
                            });
                        }

                        // Queue selected button
                        // ── Move selected tickets into an epic ──────────────────
                        // Grouping is retroactive; git is not. Tickets already merged
                        // under the old global anchor keep the branch they were built
                        // on, so a NEW epic for them is cut from that anchor — otherwise
                        // its branch wouldn't contain their code.
                        const epicSelectedBtn = document.getElementById('epic-selected-btn');
                        if (epicSelectedBtn) {
                            epicSelectedBtn.addEventListener('click', async function() {
                                const selectedIds = Array.from(checklistContent.querySelectorAll('.ticket-select-checkbox:checked'))
                                    .map(cb => cb.getAttribute('data-ticket-id'))
                                    .filter(Boolean);

                                if (selectedIds.length === 0) {
                                    window.showToast('No tickets selected', 'warning');
                                    return;
                                }

                                let existing = [];
                                try {
                                    const r = await fetch(`/api/projects/${projectId}/epics`);
                                    const d = await r.json();
                                    existing = (d && d.epics) || [];
                                } catch (e) { /* offer creation anyway */ }

                                const options = existing
                                    .map((e, i) => `${i + 1}. ${e.epicKey || ''} ${e.name} (${e.status})`)
                                    .join('\n');
                                const answer = prompt(
                                    `Move ${selectedIds.length} ticket(s) into an epic.\n\n` +
                                    (options ? `Existing epics:\n${options}\n\nEnter a number to use one, ` : '') +
                                    `or type a NEW epic name:`,
                                    ''
                                );
                                if (answer === null || !answer.trim()) return;

                                const pick = parseInt(answer.trim(), 10);
                                const chosen = (!isNaN(pick) && pick >= 1 && pick <= existing.length)
                                    ? existing[pick - 1] : null;

                                try {
                                    let res;
                                    if (chosen) {
                                        res = await fetch(`/api/epics/${chosen.id}/tickets`, {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
                                            body: JSON.stringify({ ticketIds: selectedIds })
                                        });
                                    } else {
                                        // A brand-new epic around existing work. Its branch is
                                        // cut from main — already-built code stays on the branch
                                        // it was built on; this groups the tickets, nothing more.
                                        res = await fetch(`/api/projects/${projectId}/epics/adopt`, {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
                                            body: JSON.stringify({ name: answer.trim(), ticketIds: selectedIds })
                                        });
                                    }
                                    const data = await res.json();
                                    if (!res.ok || data.error) {
                                        window.showToast(data.error || 'Could not move tickets', 'error');
                                        return;
                                    }
                                    const label = chosen ? (chosen.name) : answer.trim();
                                    window.showToast(`${data.moved || selectedIds.length} ticket(s) moved into "${label}"`, 'success');
                                    ArtifactsLoader.loadChecklist(projectId);
                                } catch (e) {
                                    window.showToast('Could not move tickets', 'error');
                                }
                            });
                        }

                        const queueSelectedBtn = document.getElementById('queue-selected-btn');
                        if (queueSelectedBtn) {
                            queueSelectedBtn.addEventListener('click', function() {
                                const selectedIds = Array.from(checklistContent.querySelectorAll('.ticket-select-checkbox:checked'))
                                    .map(cb => parseInt(cb.getAttribute('data-ticket-id'), 10));

                                if (selectedIds.length === 0) {
                                    window.showToast('No tickets selected', 'warning');
                                    return;
                                }

                                if (!confirm(`Queue ${selectedIds.length} ticket(s) for build?`)) {
                                    return;
                                }

                                // Call queue API
                                fetch(`/projects/${projectId}/api/checklist/queue/`, {
                                    method: 'POST',
                                    headers: {
                                        'Content-Type': 'application/json',
                                        'X-CSRFToken': getCsrfToken()
                                    },
                                    body: JSON.stringify({ ticket_ids: selectedIds })
                                })
                                .then(response => response.json())
                                .then(data => {
                                    if (data.success) {
                                        window.showToast(`${selectedIds.length} ticket(s) queued for build`, 'success');
                                        // Clear selection
                                        ticketCheckboxes.forEach(checkbox => {
                                            checkbox.checked = false;
                                        });
                                        if (selectAllCheckbox) {
                                            selectAllCheckbox.checked = false;
                                        }
                                        updateActionBar();
                                        // Reload checklist to show updated status
                                        ArtifactsLoader.loadChecklist(projectId);
                                    } else {
                                        window.showToast(data.error || 'Failed to queue tickets', 'error');
                                    }
                                })
                                .catch(error => {
                                    console.error('Error queueing tickets:', error);
                                    window.showToast('Error queueing tickets', 'error');
                                });
                            });
                        }

                        // Delete selected button
                        const deleteSelectedBtn = document.getElementById('delete-selected-btn');
                        if (deleteSelectedBtn) {
                            deleteSelectedBtn.addEventListener('click', function() {
                                const selectedIds = Array.from(checklistContent.querySelectorAll('.ticket-select-checkbox:checked'))
                                    .map(cb => parseInt(cb.getAttribute('data-ticket-id'), 10));

                                if (selectedIds.length === 0) {
                                    window.showToast('No tickets selected', 'warning');
                                    return;
                                }

                                if (!confirm(`Delete ${selectedIds.length} ticket(s)? This action cannot be undone.`)) {
                                    return;
                                }

                                // Call bulk delete API
                                fetch(`/projects/${projectId}/api/checklist/bulk-delete/`, {
                                    method: 'POST',
                                    headers: {
                                        'Content-Type': 'application/json',
                                        'X-CSRFToken': getCsrfToken()
                                    },
                                    body: JSON.stringify({ ticket_ids: selectedIds })
                                })
                                .then(response => response.json())
                                .then(data => {
                                    if (data.success) {
                                        window.showToast(`${data.deleted_count} ticket(s) deleted`, 'success');
                                        // Reload checklist
                                        ArtifactsLoader.loadChecklist(projectId);
                                    } else {
                                        window.showToast(data.error || 'Failed to delete tickets', 'error');
                                    }
                                })
                                .catch(error => {
                                    console.error('Error deleting tickets:', error);
                                    window.showToast('Error deleting tickets', 'error');
                                });
                            });
                        }
                    };

                    // Function to update checklist item status
                    const updateChecklistItemStatus = (itemId, newStatus, oldStatus) => {
                        const projectId = getCurrentProjectId();
                        if (!projectId) {
                            console.warn('[ArtifactsLoader] No project ID available for status update');
                            showStatusUpdateError('Project ID not available');
                            return;
                        }
                        const dropdown = document.querySelector(`.status-dropdown[data-item-id="${itemId}"]`);
                        if (dropdown) {
                            dropdown.disabled = true;
                            dropdown.style.opacity = '0.6';
                        }
                        // Call backend API
                        fetch(`/projects/${projectId}/api/checklist/update/`, {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                'X-CSRFToken': getCsrfToken(),
                            },
                            body: JSON.stringify({ item_id: itemId, status: newStatus })
                        })
                        .then(response => response.json())
                        .then(data => {
                            if (data.success) {
                                if (dropdown) {
                                    dropdown.disabled = false;
                                    dropdown.style.opacity = '1';
                                    dropdown.setAttribute('data-current-status', newStatus);
                                }
                                // Update the item in the checklist array (if available)
                                const item = checklist.find(i => i.id == itemId);
                                if (item) {
                                    item.status = newStatus;
                                    item.updated_at = data.updated_at || new Date().toISOString();
                                }
                                // Update the visual state in the main list (status circle color is handled by CSS)
                                const itemElement = document.querySelector(`[data-id="${itemId}"]`);
                                if (itemElement) {
                                    itemElement.classList.remove('open', 'in-progress', 'done', 'failed', 'blocked');
                                    itemElement.classList.add(newStatus.replace('_', '-'));
                                }
                                showStatusUpdateSuccess(newStatus);
                            } else {
                                showStatusUpdateError(data.error || 'Failed to update status');
                                if (dropdown) {
                                    dropdown.disabled = false;
                                    dropdown.style.opacity = '1';
                                }
                            }
                        })
                        .catch(error => {
                            showStatusUpdateError(error.message || 'Failed to update status');
                            if (dropdown) {
                                dropdown.disabled = false;
                                dropdown.style.opacity = '1';
                            }
                        });
                    };

                    // Function to update checklist item role/assignment
                    const updateChecklistItemRole = (itemId, newRole, oldRole) => {
                        const projectId = getCurrentProjectId();
                        if (!projectId) {
                            console.warn('[ArtifactsLoader] No project ID available for role update');
                            showRoleUpdateError('Project ID not available');
                            return;
                        }
                        const dropdown = document.querySelector(`.role-dropdown[data-item-id="${itemId}"]`);
                        if (dropdown) {
                            dropdown.disabled = true;
                            dropdown.style.opacity = '0.6';
                        }
                        // Call backend API
                        fetch(`/projects/${projectId}/api/checklist/update/`, {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                'X-CSRFToken': getCsrfToken(),
                            },
                            body: JSON.stringify({ item_id: itemId, role: newRole })
                        })
                        .then(response => response.json())
                        .then(data => {
                            if (data.success) {
                                if (dropdown) {
                                    dropdown.disabled = false;
                                    dropdown.style.opacity = '1';
                                    dropdown.setAttribute('data-current-role', newRole);
                                }
                                // Update the item in the checklist array (if available)
                                const item = checklist.find(i => i.id == itemId);
                                if (item) {
                                    item.role = newRole;
                                    item.updated_at = data.updated_at || new Date().toISOString();
                                }
                                // Update the visual state in the main list
                                const itemElement = document.querySelector(`[data-id="${itemId}"]`);
                                if (itemElement) {
                                    itemElement.classList.remove('user', 'agent');
                                    itemElement.classList.add(newRole);
                                    const roleBadge = itemElement.querySelector('.role-badge');
                                    if (roleBadge) {
                                        roleBadge.className = `role-badge ${newRole}`;
                                        roleBadge.textContent = newRole.charAt(0).toUpperCase() + newRole.slice(1);
                                    }
                                }
                                showRoleUpdateSuccess(newRole);
                            } else {
                                showRoleUpdateError(data.error || 'Failed to update role');
                                if (dropdown) {
                                    dropdown.disabled = false;
                                    dropdown.style.opacity = '1';
                                }
                            }
                        })
                        .catch(error => {
                            showRoleUpdateError(error.message || 'Failed to update role');
                            if (dropdown) {
                                dropdown.disabled = false;
                                dropdown.style.opacity = '1';
                            }
                        });
                    };

                    // Function to show status update success message
                    const showStatusUpdateSuccess = (newStatus) => {
                        const statusUpdateMessage = document.getElementById('status-update-message');
                        if (statusUpdateMessage) {
                            statusUpdateMessage.textContent = `Status updated to: ${newStatus}`;
                            statusUpdateMessage.style.display = 'block';
                            setTimeout(() => {
                                statusUpdateMessage.style.display = 'none';
                            }, 3000);
                        }
                    };

                    // Function to show role update success message
                    const showRoleUpdateSuccess = (newRole) => {
                        const roleUpdateMessage = document.getElementById('role-update-message');
                        if (roleUpdateMessage) {
                            roleUpdateMessage.textContent = `Role updated to: ${newRole}`;
                            roleUpdateMessage.style.display = 'block';
                            setTimeout(() => {
                                roleUpdateMessage.style.display = 'none';
                            }, 3000);
                        }
                    };

                    // Function to show status update error message
                    const showStatusUpdateError = (errorMessage) => {
                        const statusUpdateError = document.getElementById('status-update-error');
                        if (statusUpdateError) {
                            statusUpdateError.textContent = `Error updating status: ${errorMessage}`;
                            statusUpdateError.style.display = 'block';
                            setTimeout(() => {
                                statusUpdateError.style.display = 'none';
                            }, 5000);
                        }
                    };

                    // Function to show role update error message
                    const showRoleUpdateError = (errorMessage) => {
                        const roleUpdateError = document.getElementById('role-update-error');
                        if (roleUpdateError) {
                            roleUpdateError.textContent = `Error updating role: ${errorMessage}`;
                            roleUpdateError.style.display = 'block';
                            setTimeout(() => {
                                roleUpdateError.style.display = 'none';
                            }, 5000);
                        }
                    };

                    // Helper to apply all filters
                    const applyAllFilters = () => {
                        const filterStatus = statusFilter ? statusFilter.value : 'all';
                        const filterRole = roleFilter ? roleFilter.value : 'all';
                        const filterFile = fileFilter ? fileFilter.value : 'all';
                        const filterConv = conversationFilter ? conversationFilter.value : 'all';
                        const filterEpic = epicFilter ? epicFilter.value : 'all';
                        renderChecklist(filterStatus, filterRole, filterFile, filterConv, filterEpic);
                    };

                    // Attach event listeners for filters
                    statusFilter.addEventListener('change', applyAllFilters);
                    roleFilter.addEventListener('change', applyAllFilters);

                    if (fileFilter) {
                        fileFilter.addEventListener('change', applyAllFilters);
                    }

                    if (conversationFilter) {
                        conversationFilter.addEventListener('change', applyAllFilters);
                    }

                    if (epicFilter) {
                        epicFilter.addEventListener('change', applyAllFilters);
                    }

                    if (groupByFilter) {
                        groupByFilter.addEventListener('change', function() {
                            window.__lfgTicketGroupBy = this.value;
                            try { localStorage.setItem(groupByKey, this.value); } catch (e) {}
                            applyAllFilters();
                        });
                    }

                    clearFiltersBtn.addEventListener('click', function() {
                        statusFilter.value = 'all';
                        roleFilter.value = 'all';
                        if (fileFilter) fileFilter.value = 'all';
                        if (conversationFilter) conversationFilter.value = 'all';
                        if (epicFilter) epicFilter.value = 'all';
                        // Grouping is a view preference, not a filter — Clear leaves it alone.
                        renderChecklist();
                    });
                    
                    // Add delete all button event listener
                    const deleteAllBtn = document.getElementById('delete-all-checklist');
                    if (deleteAllBtn) {
                        deleteAllBtn.addEventListener('click', function() {
                            if (checklist.length === 0) {
                                showToast('No items to delete', 'info');
                                return;
                            }
                            
                            if (confirm(`Are you sure you want to delete ALL ${checklist.length} checklist items? This action cannot be undone.`)) {
                                // Show loading state
                                this.disabled = true;
                                this.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Deleting...';
                                
                                // Delete all items
                                const deletePromises = checklist.map(item => 
                                    fetch(`/projects/${projectId}/api/checklist/${item.id}/delete/`, {
                                        method: 'DELETE',
                                        headers: {
                                            'X-CSRFToken': getCsrfToken()
                                        }
                                    })
                                );
                                
                                Promise.all(deletePromises)
                                    .then(responses => {
                                        const failedDeletions = responses.filter(r => !r.ok).length;
                                        if (failedDeletions === 0) {
                                            showToast('All checklist items deleted successfully', 'success');
                                        } else {
                                            showToast(`Deleted ${checklist.length - failedDeletions} items. ${failedDeletions} failed.`, 'warning');
                                        }
                                        // Reload the checklist
                                        ArtifactsLoader.loadChecklist(projectId);
                                    })
                                    .catch(error => {
                                        console.error('Error deleting items:', error);
                                        showToast('Error deleting items', 'error');
                                        // Re-enable button
                                        this.disabled = false;
                                        this.innerHTML = '<i class="fas fa-trash-alt"></i> Delete All';
                                    });
                            }
                        });
                    }

                    // Add Linear sync button event listener for checklist
                    const syncChecklistLinearBtn = document.getElementById('sync-checklist-linear');
                    if (syncChecklistLinearBtn) {
                        syncChecklistLinearBtn.addEventListener('click', async function() {
                            try {
                                // First check if Linear API key is configured
                                const configResponse = await fetch(`/projects/${projectId}/api/linear/teams/`);
                                const configData = await configResponse.json();
                                
                                if (!configData.success) {
                                    window.showToast(configData.error || 'Linear API key not configured. Please go to Integrations to add your Linear API key.', 'error');
                                    return;
                                }
                                
                                // Show project selection popup
                                window.showLinearProjectSelectionPopup(projectId, configData.teams);
                            } catch (error) {
                                console.error('Error checking Linear configuration:', error);
                                window.showToast('Error connecting to Linear. Please check your configuration.', 'error');
                            }
                        });
                    }
                    
                    // Add dropdown toggle functionality
                    const dropdownToggle = document.getElementById('checklist-actions-dropdown');
                    const dropdownMenu = document.getElementById('checklist-actions-menu');
                    
                    if (dropdownToggle && dropdownMenu) {
                        // Toggle dropdown on button click
                        dropdownToggle.addEventListener('click', function(e) {
                            e.stopPropagation();
                            const isVisible = dropdownMenu.style.display === 'block';
                            dropdownMenu.style.display = isVisible ? 'none' : 'block';
                        });
                        
                        // Close dropdown when clicking outside
                        document.addEventListener('click', function(e) {
                            if (!dropdownToggle.contains(e.target) && !dropdownMenu.contains(e.target)) {
                                dropdownMenu.style.display = 'none';
                            }
                        });
                        
                        // Prevent dropdown from closing when clicking inside the menu
                        dropdownMenu.addEventListener('click', function(e) {
                            e.stopPropagation();
                        });
                    }
                    
                    // Helper function to show toast notifications
                    function showToast(message, type = 'info') {
                        // Create toast element if it doesn't exist
                        let toastContainer = document.getElementById('toast-container');
                        if (!toastContainer) {
                            toastContainer = document.createElement('div');
                            toastContainer.id = 'toast-container';
                            toastContainer.style.cssText = 'position: fixed; top: 20px; right: 20px; z-index: 9999;';
                            document.body.appendChild(toastContainer);
                        }
                        
                        const toast = document.createElement('div');
                        toast.className = `toast toast-${type}`;
                        toast.style.cssText = 'background: #333; color: white; padding: 12px 24px; border-radius: 4px; margin-bottom: 10px; box-shadow: 0 2px 8px rgba(0,0,0,0.2); animation: slideIn 0.3s ease;';
                        
                        if (type === 'success') {
                            toast.style.background = '#4CAF50';
                        } else if (type === 'error') {
                            toast.style.background = '#f44336';
                        }
                        
                        toast.textContent = message;
                        toastContainer.appendChild(toast);
                        
                        // Remove toast after 5 seconds
                        setTimeout(() => {
                            toast.style.animation = 'slideOut 0.3s ease';
                            setTimeout(() => toast.remove(), 300);
                        }, 5000);
                    }
                    
                    // Helper function to get CSRF token
                    function getCookie(name) {
                        let cookieValue = null;
                        if (document.cookie && document.cookie !== '') {
                            const cookies = document.cookie.split(';');
                            for (let i = 0; i < cookies.length; i++) {
                                const cookie = cookies[i].trim();
                                if (cookie.substring(0, name.length + 1) === (name + '=')) {
                                    cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
                                    break;
                                }
                            }
                        }
                        return cookieValue;
                    }
                    
                    // Function to show Linear project selection popup
                    async function showLinearProjectSelectionPopup(projectId, teams) {
                        // Create popup overlay
                        const overlay = document.createElement('div');
                        overlay.className = 'linear-popup-overlay';
                        overlay.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.7); z-index: 10000; display: flex; align-items: center; justify-content: center;';
                        
                        // Create popup container
                        const popup = document.createElement('div');
                        popup.className = 'linear-popup';
                        popup.style.cssText = 'background: #2a2a2a; padding: 30px; border-radius: 8px; max-width: 500px; width: 90%; max-height: 80vh; overflow-y: auto; box-shadow: 0 4px 20px rgba(0,0,0,0.5);';
                        
                        // Check if we have teams
                        if (!teams || teams.length === 0) {
                            popup.innerHTML = `
                                <h3 style="color: #fff; margin-bottom: 20px;">No Linear Teams Found</h3>
                                <p style="color: #ccc; margin-bottom: 20px;">Please make sure your Linear API key has access to at least one team.</p>
                                <button class="close-popup-btn" style="background: #666; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer;">Close</button>
                            `;
                            overlay.appendChild(popup);
                            document.body.appendChild(overlay);
                            
                            popup.querySelector('.close-popup-btn').addEventListener('click', () => {
                                overlay.remove();
                            });
                            return;
                        }
                        
                        // Get current project info
                        const projectResponse = await fetch(`/projects/${projectId}/`);
                        const projectData = await projectResponse.json();
                        const currentLinearProjectId = projectData.linear_project_id;
                        
                        let popupHTML = `
                            <h3 style="color: #fff; margin-bottom: 20px;">Sync with Linear Team</h3>
                            <div class="linear-teams-container">
                        `;
                        
                        // Add team selection if multiple teams
                        if (teams.length > 1) {
                            popupHTML += `
                                <div style="margin-bottom: 20px;">
                                    <label style="color: #ccc; display: block; margin-bottom: 8px;">Select Team:</label>
                                    <select id="linear-team-select" style="width: 100%; padding: 8px; background: #1a1a1a; border: 1px solid #444; color: #fff; border-radius: 4px;">
                                        ${teams.map(team => `<option value="${team.id}">${team.name}</option>`).join('')}
                                    </select>
                                </div>
                            `;
                        }
                        
                        popupHTML += `
                            <div style="margin-bottom: 20px;">
                                <label style="color: #ccc; display: block; margin-bottom: 8px;">Select Project:</label>
                                <div id="linear-projects-loading" style="color: #888; text-align: center; padding: 20px;">
                                    <i class="fas fa-spinner fa-spin"></i> Loading projects...
                                </div>
                                <select id="linear-project-select" style="width: 100%; padding: 8px; background: #1a1a1a; border: 1px solid #444; color: #fff; border-radius: 4px; display: none;">
                                    <option value="">Select a project...</option>
                                </select>
                            </div>
                            
                            <div style="margin-bottom: 20px;">
                                <button id="create-new-project-btn" style="background: #5856d6; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer; margin-right: 10px;">
                                    <i class="fas fa-plus"></i> Create New Project
                                </button>
                            </div>
                            
                            <div id="new-project-form" style="display: none; margin-bottom: 20px; padding: 20px; background: #1a1a1a; border-radius: 4px;">
                                <h4 style="color: #fff; margin-bottom: 15px;">Create New Linear Project</h4>
                                <input type="text" id="new-project-name" placeholder="Project Name" style="width: 100%; padding: 8px; background: #2a2a2a; border: 1px solid #444; color: #fff; border-radius: 4px; margin-bottom: 10px;">
                                <textarea id="new-project-description" placeholder="Project Description (optional)" style="width: 100%; padding: 8px; background: #2a2a2a; border: 1px solid #444; color: #fff; border-radius: 4px; min-height: 80px; margin-bottom: 10px;"></textarea>
                                <button id="confirm-create-project" style="background: #4CAF50; color: white; border: none; padding: 8px 16px; border-radius: 4px; cursor: pointer; margin-right: 10px;">Create</button>
                                <button id="cancel-create-project" style="background: #666; color: white; border: none; padding: 8px 16px; border-radius: 4px; cursor: pointer;">Cancel</button>
                            </div>
                            
                            <div style="display: flex; justify-content: flex-end; gap: 10px;">
                                <button class="cancel-popup-btn" style="background: #666; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer;">Cancel</button>
                                <button class="confirm-popup-btn" style="background: #5856d6; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer;">Sync with Selected Team</button>
                            </div>
                        </div>
                        `;
                        
                        popup.innerHTML = popupHTML;
                        overlay.appendChild(popup);
                        document.body.appendChild(overlay);
                        
                        // Elements
                        const teamSelect = popup.querySelector('#linear-team-select');
                        const projectSelect = popup.querySelector('#linear-project-select');
                        const projectsLoading = popup.querySelector('#linear-projects-loading');
                        const createNewBtn = popup.querySelector('#create-new-project-btn');
                        const newProjectForm = popup.querySelector('#new-project-form');
                        const confirmBtn = popup.querySelector('.confirm-popup-btn');
                        const cancelBtn = popup.querySelector('.cancel-popup-btn');
                        
                        // Load projects for the selected team
                        async function loadProjects(teamId) {
                            projectsLoading.style.display = 'block';
                            projectSelect.style.display = 'none';
                            
                            const response = await fetch(`/projects/${projectId}/api/linear/projects/?team_id=${teamId}`);
                            const data = await response.json();
                            
                            if (data.success && data.projects) {
                                projectSelect.innerHTML = '<option value="">Select a project...</option>';
                                data.projects.forEach(project => {
                                    const selected = project.id === currentLinearProjectId ? 'selected' : '';
                                    projectSelect.innerHTML += `<option value="${project.id}" ${selected}>${project.name}</option>`;
                                });
                                projectsLoading.style.display = 'none';
                                projectSelect.style.display = 'block';
                                
                                // Enable confirm button if a project is already selected
                                if (currentLinearProjectId && projectSelect.value) {
                                    confirmBtn.disabled = false;
                                }
                            }
                        }
                        
                        // Initial load
                        const initialTeamId = teams.length === 1 ? teams[0].id : teamSelect.value;
                        loadProjects(initialTeamId);
                        
                        // Team change handler
                        if (teamSelect) {
                            teamSelect.addEventListener('change', (e) => {
                                loadProjects(e.target.value);
                            });
                        }
                        
                        // Project selection handler
                        projectSelect.addEventListener('change', (e) => {
                            confirmBtn.disabled = !e.target.value;
                        });
                        
                        // Create new project handlers
                        createNewBtn.addEventListener('click', () => {
                            newProjectForm.style.display = 'block';
                            createNewBtn.style.display = 'none';
                        });
                        
                        popup.querySelector('#cancel-create-project').addEventListener('click', () => {
                            newProjectForm.style.display = 'none';
                            createNewBtn.style.display = 'block';
                        });
                        
                        popup.querySelector('#confirm-create-project').addEventListener('click', async () => {
                            const projectName = popup.querySelector('#new-project-name').value;
                            const projectDescription = popup.querySelector('#new-project-description').value;
                            
                            if (!projectName) {
                                showToast('Please enter a project name', 'error');
                                return;
                            }
                            
                            const currentTeamId = teams.length === 1 ? teams[0].id : teamSelect.value;
                            
                            // Create the project via API
                            showToast('Creating new Linear project...', 'info');
                            
                            try {
                                const createResponse = await fetch(`/projects/${projectId}/api/linear/create-project/`, {
                                    method: 'POST',
                                    headers: {
                                        'Content-Type': 'application/json',
                                        'X-CSRFToken': getCookie('csrftoken')
                                    },
                                    body: JSON.stringify({
                                        team_id: currentTeamId,
                                        name: projectName,
                                        description: projectDescription
                                    })
                                });
                                
                                const createData = await createResponse.json();
                                
                                if (createData.success) {
                                    showToast('Linear project created successfully!', 'success');
                                    
                                    // Hide the form
                                    newProjectForm.style.display = 'none';
                                    createNewBtn.style.display = 'block';
                                    
                                    // Clear form fields
                                    popup.querySelector('#new-project-name').value = '';
                                    popup.querySelector('#new-project-description').value = '';
                                    
                                    // Reload projects and select the new one
                                    await loadProjects(currentTeamId);
                                    
                                    // Select the newly created project
                                    if (createData.project && createData.project.id) {
                                        projectSelect.value = createData.project.id;
                                        confirmBtn.disabled = false;
                                    }
                                } else {
                                    showToast(createData.error || 'Failed to create Linear project', 'error');
                                }
                            } catch (error) {
                                console.error('Error creating Linear project:', error);
                                showToast('Error creating Linear project', 'error');
                            }
                        });
                        
                        // Cancel handler
                        cancelBtn.addEventListener('click', () => {
                            overlay.remove();
                        });
                        
                        // Confirm handler
                        confirmBtn.addEventListener('click', async () => {
                            const selectedTeamId = teams.length === 1 ? teams[0].id : teamSelect.value;
                            
                            if (!selectedTeamId) {
                                showToast('Please select a team', 'error');
                                return;
                            }
                            
                            // Save the selected team to the backend
                            const saveResponse = await fetch(`/projects/${projectId}/update/`, {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/x-www-form-urlencoded',
                                    'X-CSRFToken': getCookie('csrftoken')
                                },
                                body: new URLSearchParams({
                                    'name': projectData.name || '',
                                    'description': projectData.description || '',
                                    'linear_sync_enabled': 'on',
                                    'linear_team_id': selectedTeamId,
                                    'linear_project_id': ''
                                })
                            });
                            
                            if (saveResponse.ok) {
                                // Close popup
                                overlay.remove();
                                
                                // Show progress overlay
                                const progressOverlay = document.createElement('div');
                                progressOverlay.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.8); display: flex; align-items: center; justify-content: center; z-index: 10000;';
                                
                                const progressContainer = document.createElement('div');
                                progressContainer.style.cssText = 'background: #2a2a2a; padding: 30px; border-radius: 8px; min-width: 400px; text-align: center;';
                                
                                progressContainer.innerHTML = `
                                    <h3 style="color: #fff; margin-bottom: 20px;">Syncing with Linear</h3>
                                    <div style="margin-bottom: 15px;">
                                        <div style="background: #444; height: 20px; border-radius: 10px; overflow: hidden;">
                                            <div id="sync-progress-bar-2" style="background: #5856d6; height: 100%; width: 0%; transition: width 0.3s ease;"></div>
                                        </div>
                                    </div>
                                    <p id="sync-progress-text-2" style="color: #ccc; margin: 0;">Initializing sync...</p>
                                `;
                                
                                progressOverlay.appendChild(progressContainer);
                                document.body.appendChild(progressOverlay);
                                
                                // Simulate progress while waiting for response
                                const progressBar = document.getElementById('sync-progress-bar-2');
                                const progressText = document.getElementById('sync-progress-text-2');
                                
                                progressBar.style.width = '20%';
                                progressText.textContent = 'Connecting to Linear...';
                                
                                try {
                                    const syncResponse = await fetch(`/projects/${projectId}/api/linear/sync/`, {
                                        method: 'POST',
                                        headers: {
                                            'Content-Type': 'application/json',
                                            'X-CSRFToken': getCookie('csrftoken')
                                        },
                                    });
                                    
                                    progressBar.style.width = '60%';
                                    progressText.textContent = 'Processing items...';
                                    
                                    const syncData = await syncResponse.json();
                                    
                                    progressBar.style.width = '100%';
                                    
                                    if (syncData.success) {
                                        progressText.textContent = `Synced ${syncData.results?.created || 0} items successfully!`;
                                        
                                        // Show completion for a moment
                                        setTimeout(() => {
                                            progressOverlay.remove();
                                            showToast(syncData.message || 'Tasks synced successfully!', 'success');
                                            ArtifactsLoader.loadChecklist(projectId);
                                        }, 1500);
                                    } else {
                                        progressText.textContent = 'Sync failed!';
                                        progressBar.style.background = '#f44336';
                                        
                                        setTimeout(() => {
                                            progressOverlay.remove();
                                            showToast(syncData.error || 'Failed to sync tasks', 'error');
                                        }, 1500);
                                    }
                                } catch (error) {
                                    progressBar.style.width = '100%';
                                    progressBar.style.background = '#f44336';
                                    progressText.textContent = 'Network error!';
                                    
                                    setTimeout(() => {
                                        progressOverlay.remove();
                                        showToast('Network error during sync', 'error');
                                    }, 1500);
                                }
                            } else {
                                showToast('Failed to save Linear team selection', 'error');
                            }
                        });
                        
                        // Close on overlay click
                        overlay.addEventListener('click', (e) => {
                            if (e.target === overlay) {
                                overlay.remove();
                            }
                        });
                    }

                    // Initial render
                    renderChecklist();
                })
                .catch(error => {
                    if (requestId !== this._checklistRequestId) return;
                    console.error('[ArtifactsLoader] Error fetching checklist:', error);
                    checklistTab.innerHTML = `
                        <div class="error-state">
                            <div class="error-state-icon">
                                <i class="fas fa-exclamation-triangle"></i>
                            </div>
                            <div class="error-state-text">
                                Error loading checklist. Please try again.
                            </div>
                        </div>
                    `;
                });
        },

        /**
         * Load app preview from ServerConfig for the current project
         * @param {number} projectId - The ID of the current project
         * @param {number} conversationId - Optional conversation ID (not used for ServerConfig)
         */
        loadAppPreview: function(projectId, conversationId) {

            if (!projectId) {
                console.warn('[ArtifactsLoader] No project ID provided for loading app preview');
                return;
            }

            // Get app tab elements
            const appTab = document.getElementById('apps');
            const appLoading = document.getElementById('app-loading');
            const appEmpty = document.getElementById('app-empty');
            const appFrameContainer = document.getElementById('app-frame-container');
            const appIframe = document.getElementById('app-iframe');
            
            if (!appTab || !appLoading || !appEmpty || !appFrameContainer || !appIframe) {
                console.warn('[ArtifactsLoader] One or more app tab elements not found');
                return;
            }
            
            // Show loading state
            appEmpty.style.display = 'none';
            appFrameContainer.style.display = 'none';
            appLoading.style.display = 'block';
            
            // Fetch server configs from API
            const serverConfigsUrl = `/projects/${projectId}/api/server-configs/`;
            
            fetch(serverConfigsUrl)
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`Network response was not ok: ${response.status} ${response.statusText}`);
                    }
                    return response.json();
                })
                .then(data => {
                    
                    // Process server configs
                    const serverConfigs = data.server_configs || [];
                    
                    if (serverConfigs.length === 0) {
                        // Show empty state if no server configs found
                        showEmptyState("No application servers found. Start a server using the chat interface by running commands like 'npm start' or 'python manage.py runserver'.");
                        return;
                    }
                    
                    // Find the first application server or use the first config
                    let selectedConfig = serverConfigs.find(config => config.type === 'application') || serverConfigs[0];
                    
                    // If there are multiple configs, you could potentially show a selector here
                    if (serverConfigs.length > 1) {
                    }
                    
                    // Construct the URL for the iframe using localhost and the configured port
                    const appUrl = `http://localhost:${selectedConfig.port}/`;
                    
                    // First, check if the server is actually running by testing the URL
                    
                    // Test server connectivity before loading iframe
                    fetch(appUrl, {
                        method: 'GET',
                        mode: 'no-cors', // Avoid CORS issues for connectivity test
                        cache: 'no-cache'
                    })
                    .then(() => {
                        loadIframeApp(appUrl, selectedConfig);
                    })
                    .catch((error) => {
                        console.error(`[ArtifactsLoader] Server connectivity test failed for ${appUrl}:`, error);
                        showServerNotRunningError(selectedConfig.port);
                    });
                    
                    // Function to load the app in iframe after connectivity is confirmed
                    function loadIframeApp(iframeUrl, config) {
                        
                        // Use setTimeout to ensure DOM is ready
                        setTimeout(() => {
                            // Show URL panel and update URL
                            const urlPanel = document.getElementById('app-url-panel');
                            const urlInput = document.getElementById('app-url-input');
                            const refreshBtn = document.getElementById('app-refresh-btn');
                            const restartServerBtn = document.getElementById('app-restart-server-btn');
                            
                            if (urlPanel && urlInput) {
                                urlPanel.style.display = 'block';
                                urlInput.value = iframeUrl;
                            
                            // Handle URL input
                            urlInput.onkeypress = function(e) {
                                if (e.key === 'Enter') {
                                    const newUrl = this.value.trim();
                                    if (newUrl) {
                                        appIframe.src = newUrl;
                                    }
                                }
                            };
                            
                            // Select all on focus
                            urlInput.onfocus = function() {
                                this.select();
                            };
                        } else {
                            console.error('[ArtifactsLoader] URL panel elements not found', {urlPanel, urlInput});
                        }
                        
                        // Set up refresh button
                        if (refreshBtn) {
                            refreshBtn.onclick = function() {
                                // Force reload by clearing and resetting src
                                const currentSrc = appIframe.src;
                                appIframe.src = '';
                                setTimeout(() => {
                                    appIframe.src = currentSrc;
                                }, 100);
                            };
                            
                            // Add hover effect
                            refreshBtn.onmouseover = function() {
                                this.style.background = '#5a6578';
                            };
                            refreshBtn.onmouseout = function() {
                                this.style.background = '#4a5568';
                            };
                        }
                        
                        // Set up restart server button
                        if (restartServerBtn) {
                            restartServerBtn.onclick = function() {
                                // Disable button and show loading state
                                this.disabled = true;
                                this.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Restarting...';
                                window.ArtifactsLoader.checkAndRestartServers(projectId);
                            };
                            
                            // Add hover effect
                            restartServerBtn.onmouseover = function() {
                                if (!this.disabled) {
                                    this.style.background = '#7c3aed';
                                }
                            };
                            restartServerBtn.onmouseout = function() {
                                if (!this.disabled) {
                                    this.style.background = '#8b5cf6';
                                }
                            };
                        }
                        }, 100); // Small delay to ensure DOM is ready
                        
                        // Set up iframe load tracking
                        let hasLoaded = false;
                        let timeoutId = null;
                        
                        // Set up iframe event handlers
                        appIframe.onload = function() {
                            hasLoaded = true;
                            clearTimeout(timeoutId);
                            
                            appLoading.style.display = 'none';
                            appFrameContainer.style.display = 'flex';
                        };
                        
                        appIframe.onerror = function(e) {
                            console.error('[ArtifactsLoader] Error loading app iframe:', e);
                            hasLoaded = true;
                            clearTimeout(timeoutId);
                            showErrorState(`Failed to load application from port ${config.port}. The server may have stopped or encountered an error.`);
                        };
                        
                        // Set up timeout as fallback
                        timeoutId = setTimeout(() => {
                            if (!hasLoaded) {
                                console.warn('[ArtifactsLoader] App iframe taking too long to load');
                                showErrorState(`Application is taking too long to load from port ${config.port}. The server may be slow to respond.`);
                            }
                        }, 10000); // 10 second timeout for verified servers
                        
                        // Set the iframe source to load the app
                        appIframe.src = iframeUrl;
                        
                        // Adjust the container to fill available space
                        appTab.style.overflow = 'hidden';
                        
                        // Set up console functionality
                        setupConsole();
                    }
                    
                    // Function to set up console functionality
                    function setupConsole() {
                        const consolePanel = document.getElementById('console-panel');
                        const consoleOutput = document.getElementById('console-output');
                        const showConsoleBtn = document.getElementById('show-console-btn');
                        const toggleConsoleBtn = document.getElementById('toggle-console-btn');
                        const clearConsoleBtn = document.getElementById('clear-console-btn');
                        const pipeConsoleBtn = document.getElementById('pipe-console-btn');
                        
                        if (!consolePanel || !consoleOutput || !showConsoleBtn) {
                            console.warn('[ArtifactsLoader] Console elements not found');
                            return;
                        }
                        
                        // Show the console button
                        showConsoleBtn.style.display = 'block';
                        
                        // Console visibility state
                        let isConsoleVisible = false;
                        
                        // Store all console logs
                        const consoleLogs = [];
                        
                        // Function to toggle console visibility
                        function toggleConsole() {
                            isConsoleVisible = !isConsoleVisible;
                            if (isConsoleVisible) {
                                consolePanel.style.display = 'flex';
                                showConsoleBtn.style.display = 'none';
                                // Adjust iframe container height
                                const iframeContainer = appIframe.parentElement;
                                if (iframeContainer) {
                                    iframeContainer.style.height = 'calc(100% - 200px)';
                                }
                            } else {
                                consolePanel.style.display = 'none';
                                showConsoleBtn.style.display = 'block';
                                // Restore iframe container height
                                const iframeContainer = appIframe.parentElement;
                                if (iframeContainer) {
                                    iframeContainer.style.height = '100%';
                                }
                            }
                        }
                        
                        // Set up event handlers
                        showConsoleBtn.onclick = toggleConsole;
                        if (toggleConsoleBtn) {
                            toggleConsoleBtn.onclick = toggleConsole;
                        }
                        
                        if (clearConsoleBtn) {
                            clearConsoleBtn.onclick = function() {
                                consoleOutput.innerHTML = '';
                                consoleLogs.length = 0; // Clear the logs array
                            };
                        }
                        
                        if (pipeConsoleBtn) {
                            // Add hover effect
                            pipeConsoleBtn.onmouseover = function() {
                                this.style.color = '#8b5cf6';
                            };
                            pipeConsoleBtn.onmouseout = function() {
                                this.style.color = '#999';
                            };
                            
                            pipeConsoleBtn.onclick = function() {
                                if (consoleLogs.length === 0) {
                                    alert('No console logs to send');
                                    return;
                                }
                                
                                // Format logs for chat
                                let formattedLogs = "```console\n";
                                consoleLogs.forEach(log => {
                                    const typeIcon = {
                                        'error': '❌',
                                        'warn': '⚠️',
                                        'info': 'ℹ️',
                                        'log': '📝'
                                    }[log.type] || '';
                                    
                                    formattedLogs += `${typeIcon} [${log.type.toUpperCase()}] ${log.message}\n`;
                                });
                                formattedLogs += "```";
                                
                                // Get the chat input element
                                const chatInput = document.getElementById('chat-input');
                                if (chatInput) {
                                    // Set the formatted logs as the input value
                                    chatInput.value = `Here are the console logs from the preview:\n\n${formattedLogs}`;
                                    
                                    // Focus the input
                                    chatInput.focus();
                                    
                                    // Optionally scroll to the chat input
                                    chatInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                    
                                    // Add a visual feedback
                                    this.innerHTML = '<i class="fas fa-check"></i> Sent!';
                                    setTimeout(() => {
                                        this.innerHTML = '<i class="fas fa-paper-plane"></i> Send to Chat';
                                    }, 2000);
                                } else {
                                    alert('Could not find chat input');
                                }
                            };
                        }
                        
                        // Function to add log to console
                        function addLog(type, ...args) {
                            const logEntry = document.createElement('div');
                            logEntry.style.marginBottom = '4px';
                            logEntry.style.fontFamily = 'monospace';
                            logEntry.style.fontSize = '12px';
                            
                            // Format the log message
                            const message = args.map(arg => {
                                if (typeof arg === 'object') {
                                    try {
                                        return JSON.stringify(arg, null, 2);
                                    } catch (e) {
                                        return String(arg);
                                    }
                                }
                                return String(arg);
                            }).join(' ');
                            
                            // Store the log
                            consoleLogs.push({
                                type: type,
                                message: message,
                                timestamp: new Date().toISOString()
                            });
                            
                            // Style based on type
                            switch(type) {
                                case 'error':
                                    logEntry.style.color = '#ff6b6b';
                                    logEntry.innerHTML = `<span style="color: #ff4444;">✖</span> ${escapeHtml(message)}`;
                                    break;
                                case 'warn':
                                    logEntry.style.color = '#ffd93d';
                                    logEntry.innerHTML = `<span style="color: #ffaa00;">⚠</span> ${escapeHtml(message)}`;
                                    break;
                                case 'info':
                                    logEntry.style.color = '#6bcfff';
                                    logEntry.innerHTML = `<span style="color: #4444ff;">ℹ</span> ${escapeHtml(message)}`;
                                    break;
                                default:
                                    logEntry.style.color = '#e2e8f0';
                                    logEntry.textContent = message;
                            }
                            
                            consoleOutput.appendChild(logEntry);
                            consoleOutput.scrollTop = consoleOutput.scrollHeight;
                        }
                        
                        // Helper function to escape HTML
                        function escapeHtml(text) {
                            const div = document.createElement('div');
                            div.textContent = text;
                            return div.innerHTML;
                        }
                        
                        // Try to intercept console logs from the iframe
                        try {
                            // Store original console methods
                            const originalLog = appIframe.contentWindow.console.log;
                            const originalError = appIframe.contentWindow.console.error;
                            const originalWarn = appIframe.contentWindow.console.warn;
                            const originalInfo = appIframe.contentWindow.console.info;
                            
                            // Override console methods in iframe
                            appIframe.contentWindow.console.log = function(...args) {
                                addLog('log', ...args);
                                originalLog.apply(this, args);
                            };
                            
                            appIframe.contentWindow.console.error = function(...args) {
                                addLog('error', ...args);
                                originalError.apply(this, args);
                            };
                            
                            appIframe.contentWindow.console.warn = function(...args) {
                                addLog('warn', ...args);
                                originalWarn.apply(this, args);
                            };
                            
                            appIframe.contentWindow.console.info = function(...args) {
                                addLog('info', ...args);
                                originalInfo.apply(this, args);
                            };
                            
                            // Listen for errors in iframe
                            appIframe.contentWindow.addEventListener('error', function(event) {
                                addLog('error', `${event.message} at ${event.filename}:${event.lineno}:${event.colno}`);
                            });
                            
                        } catch (e) {
                            console.warn('[ArtifactsLoader] Cannot intercept iframe console due to cross-origin restrictions');
                            addLog('warn', 'Console interception not available due to cross-origin restrictions');
                        }
                    }
                    
                    // Function to show server not running error
                    function showServerNotRunningError(port) {
                        appLoading.style.display = 'none';
                        appEmpty.style.display = 'block';
                        
                        // Hide URL panel when showing error
                        const urlPanel = document.getElementById('app-url-panel');
                        if (urlPanel) {
                            urlPanel.style.display = 'none';
                        }
                        
                        // Hide console button
                        const showConsoleBtn = document.getElementById('show-console-btn');
                        if (showConsoleBtn) {
                            showConsoleBtn.style.display = 'none';
                        }
                        
                        appEmpty.innerHTML = `
                            <div class="error-state" style="display: flex; flex-direction: column; align-items: center; padding: 2rem;">
                                <div class="error-state-icon">
                                    <i class="fas fa-server" style="font-size: 3rem; color: #ff6b6b; margin-bottom: 1rem;"></i>
                                </div>
                                <div class="error-state-title" style="font-size: 1.2rem; font-weight: 600; margin-bottom: 0.5rem; color: #ff6b6b;">
                                    Server Not Running
                                </div>
                                <div class="error-state-text" style="color: #666; line-height: 1.5; margin-bottom: 1rem;">
                                    The application server on port <strong>${port}</strong> is not accessible.
                                </div>
                                 
                                <div style="margin-top: 1rem;">
                                    <button onclick="window.ArtifactsLoader.checkAndRestartServers(${projectId})" style="background: #007bff; color: white; border: none; padding: 0.5rem 1rem; border-radius: 4px; cursor: pointer; margin-right: 0.5rem;">
                                        <i class="fas fa-refresh"></i> Check Again
                                    </button>
                                    <button onclick="window.open('http://localhost:${port}', '_blank')" style="background: #6c757d; color: white; border: none; padding: 0.5rem 1rem; border-radius: 4px; cursor: pointer;">
                                        <i class="fas fa-external-link-alt"></i> Open in New Tab
                                    </button>
                                </div>
                            </div>
                        `;
                    }
                })
                .catch(error => {
                    console.error('[ArtifactsLoader] Error fetching server configs:', error);
                    showErrorState(`Error loading server configurations: ${error.message}. Please try refreshing the page or check if the server is running.`);
                });
                
            // Helper function to show the empty state
            function showEmptyState(message) {
                appLoading.style.display = 'none';
                appEmpty.style.display = 'block';
                appEmpty.innerHTML = `
                    <div class="empty-state">
                        <div class="empty-state-icon">
                            <i class="fas fa-server" style="font-size: 3rem; color: #666; margin-bottom: 1rem;"></i>
                        </div>
                        <div class="empty-state-title" style="font-size: 1.2rem; font-weight: 600; margin-bottom: 0.5rem; color: #333;">
                            No Application Server Running
                        </div>
                        <div class="empty-state-text" style="color: #666; line-height: 1.5; white-space: pre-line;">
                            ${message}
                        </div>
                    </div>
                `;
            }
            
            // Helper function to show error state
            function showErrorState(message) {
                appLoading.style.display = 'none';
                appEmpty.style.display = 'block';
                
                // Hide URL panel when showing error
                const urlPanel = document.getElementById('app-url-panel');
                if (urlPanel) {
                    urlPanel.style.display = 'none';
                }
                
                // Hide console button
                const showConsoleBtn = document.getElementById('show-console-btn');
                if (showConsoleBtn) {
                    showConsoleBtn.style.display = 'none';
                }
                
                appEmpty.innerHTML = `
                    <div class="error-state">
                        <div class="error-state-icon">
                            <i class="fas fa-exclamation-triangle" style="font-size: 3rem; color: #ff6b6b; margin-bottom: 1rem;"></i>
                        </div>
                        <div class="error-state-title" style="font-size: 1.2rem; font-weight: 600; margin-bottom: 0.5rem; color: #ff6b6b;">
                            Server Connection Failed
                        </div>
                        <div class="error-state-text" style="color: #666; line-height: 1.5; white-space: pre-line;">
                            ${message}
                        </div>
                        <div style="margin-top: 1rem;">
                            <button onclick="window.ArtifactsLoader.loadAppPreview(${projectId})" style="background: #007bff; color: white; border: none; padding: 0.5rem 1rem; border-radius: 4px; cursor: pointer;">
                                <i class="fas fa-refresh"></i> Try Again
                            </button>
                        </div>
                    </div>
                `;
            }
        },

        /**
         * Check server status and restart if needed
         * @param {number} projectId - The ID of the current project
         */
        checkAndRestartServers: function(projectId) {
            
            if (!projectId) {
                console.warn('[ArtifactsLoader] No project ID provided for checking servers');
                return;
            }
            
            // Get app tab elements
            const appLoading = document.getElementById('app-loading');
            const appEmpty = document.getElementById('app-empty');
            const appFrameContainer = document.getElementById('app-frame-container');
            
            if (!appLoading || !appEmpty || !appFrameContainer) {
                console.warn('[ArtifactsLoader] One or more app tab elements not found');
                return;
            }
            
            // Show loading state
            appEmpty.style.display = 'none';
            appFrameContainer.style.display = 'none';
            appLoading.style.display = 'block';
            
            // Update loading message to indicate server check
            appLoading.innerHTML = '<div class="spinner"></div><div>Checking and restarting servers...</div>';
            
            // Call the new check servers API
            const url = `/projects/${projectId}/api/check-servers/`;
            
            fetch(url, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': getCsrfToken(),
                }
            })
            .then(response => {
                if (!response.ok) {
                    throw new Error(`Network response was not ok: ${response.status} ${response.statusText}`);
                }
                return response.json();
            })
            .then(data => {
                
                // Check the overall status
                if (data.status === 'all_running') {
                    // All servers are running, reload the app preview
                    setTimeout(() => {
                        this.loadAppPreview(projectId);
                    }, 1000); // Small delay to ensure servers are fully ready
                } else if (data.status === 'partial_running') {
                    // Some servers are running
                    this.showServerCheckResult(data, projectId);
                } else {
                    // Show error or status information
                    this.showServerCheckResult(data, projectId);
                }
            })
            .catch(error => {
                console.error('[ArtifactsLoader] Error checking servers:', error);
                appLoading.style.display = 'none';
                appEmpty.style.display = 'block';
                appEmpty.innerHTML = `
                    <div class="error-state">
                        <div class="error-state-icon">
                            <i class="fas fa-exclamation-triangle" style="font-size: 3rem; color: #ff6b6b; margin-bottom: 1rem;"></i>
                        </div>
                        <div class="error-state-title" style="font-size: 1.2rem; font-weight: 600; margin-bottom: 0.5rem; color: #ff6b6b;">
                            Server Check Failed
                        </div>
                        <div class="error-state-text" style="color: #666; line-height: 1.5; margin-bottom: 1rem;">
                            Error checking server status: ${error.message}
                        </div>
                        <div style="margin-top: 1rem;">
                            <button onclick="window.ArtifactsLoader.checkAndRestartServers(${projectId})" style="background: #007bff; color: white; border: none; padding: 0.5rem 1rem; border-radius: 4px; cursor: pointer;">
                                <i class="fas fa-refresh"></i> Try Again
                            </button>
                        </div>
                    </div>
                `;
            });
        },

        /**
         * Show server check results
         * @param {object} data - Server check result data
         * @param {number} projectId - The project ID
         */
        showServerCheckResult: function(data, projectId) {
            const appLoading = document.getElementById('app-loading');
            const appEmpty = document.getElementById('app-empty');
            
            appLoading.style.display = 'none';
            appEmpty.style.display = 'block';
            
            let statusIcon = 'fas fa-server';
            let statusColor = '#666';
            let statusTitle = 'Server Status';
            
            if (data.status === 'all_running') {
                statusIcon = 'fas fa-check-circle';
                statusColor = '#28a745';
                statusTitle = 'All Servers Running';
            } else if (data.status === 'partial_running') {
                statusIcon = 'fas fa-exclamation-triangle';
                statusColor = '#ffc107';
                statusTitle = 'Some Servers Running';
            } else if (data.status === 'none_running') {
                statusIcon = 'fas fa-times-circle';
                statusColor = '#dc3545';
                statusTitle = 'No Servers Running';
            } else if (data.status === 'error') {
                statusIcon = 'fas fa-exclamation-triangle';
                statusColor = '#dc3545';
                statusTitle = 'Server Check Error';
            }
            
            let serversHtml = '';
            if (data.servers && data.servers.length > 0) {
                serversHtml = '<div style="margin-top: 1rem; text-align: left;">';
                data.servers.forEach(server => {
                    let serverStatusColor = '#666';
                    let serverStatusIcon = 'fas fa-circle';
                    
                    switch(server.status) {
                        case 'running':
                            serverStatusColor = '#28a745';
                            serverStatusIcon = 'fas fa-check-circle';
                            break;
                        case 'restarted':
                            serverStatusColor = '#17a2b8';
                            serverStatusIcon = 'fas fa-sync';
                            break;
                        case 'failed':
                            serverStatusColor = '#dc3545';
                            serverStatusIcon = 'fas fa-times-circle';
                            break;
                        case 'no_command':
                            serverStatusColor = '#ffc107';
                            serverStatusIcon = 'fas fa-exclamation-circle';
                            break;
                    }
                    
                    serversHtml += `
                        <div style="margin-bottom: 0.5rem; padding: 0.5rem; background: #f8f9fa; border-radius: 4px;">
                            <div style="display: flex; align-items: center; margin-bottom: 0.25rem;">
                                <i class="${serverStatusIcon}" style="color: ${serverStatusColor}; margin-right: 0.5rem;"></i>
                                <strong>${server.type.charAt(0).toUpperCase() + server.type.slice(1)} Server (Port ${server.port})</strong>
                            </div>
                            <div style="color: #666; font-size: 0.9rem;">
                                ${server.message}
                            </div>
                            ${server.status === 'running' || server.status === 'restarted' ? 
                                `<div style="margin-top: 0.25rem;">
                                    <a href="${server.url}" target="_blank" style="color: #007bff; text-decoration: none; font-size: 0.9rem;">
                                        <i class="fas fa-external-link-alt"></i> Open ${server.url}
                                    </a>
                                </div>` : ''
                            }
                        </div>
                    `;
                });
                serversHtml += '</div>';
            }
            
            appEmpty.innerHTML = `
                <div class="server-status-state" style="display: flex; flex-direction: column; align-items: center; padding: 2rem;">
                    <div class="status-icon">
                        <i class="${statusIcon}" style="font-size: 3rem; color: ${statusColor}; margin-bottom: 1rem;"></i>
                    </div>
                    <div class="status-title" style="font-size: 1.2rem; font-weight: 600; margin-bottom: 0.5rem; color: ${statusColor};">
                        ${statusTitle}
                    </div>
                    <div class="status-message" style="color: #666; line-height: 1.5; margin-bottom: 1rem; text-align: center;">
                        ${data.message}
                    </div>
                    ${serversHtml}
                    <div style="margin-top: 1rem;">
                        <button onclick="window.ArtifactsLoader.checkAndRestartServers(${projectId})" style="background: #007bff; color: white; border: none; padding: 0.5rem 1rem; border-radius: 4px; cursor: pointer; margin-right: 0.5rem;">
                            <i class="fas fa-refresh"></i> Check Again
                        </button>
                        ${data.status === 'all_running' || data.status === 'partial_running' ? 
                            `<button onclick="window.ArtifactsLoader.loadAppPreview(${projectId})" style="background: #28a745; color: white; border: none; padding: 0.5rem 1rem; border-radius: 4px; cursor: pointer;">
                                <i class="fas fa-eye"></i> View App
                            </button>` : ''
                        }
                    </div>
                </div>
            `;
        },

        /**
         * Open app in artifacts panel with the given URL
         * @param {string} appUrl - The URL of the app (with IPv6)
         * @param {string} workspaceId - The workspace ID
         * @param {number} port - The port number
         */
        openAppInArtifacts: function(appUrl, workspaceId, port) {

            if (!appUrl) {
                console.error('[ArtifactsLoader] No app URL provided');
                return;
            }

            // Switch to the apps tab
            if (window.switchTab) {
                window.switchTab('apps');
            }

            // Open the artifacts panel if not already open
            const artifactsPanel = document.getElementById('artifacts-panel');
            const artifactsToggle = document.getElementById('artifacts-toggle');
            const appContainer = document.querySelector('.app-container');

            if (artifactsPanel && !artifactsPanel.classList.contains('open')) {
                artifactsPanel.classList.add('open');
                if (appContainer) appContainer.classList.add('artifacts-expanded');
                if (artifactsToggle) artifactsToggle.classList.add('active');
            }

            // Get UI elements
            const appUrlPanel = document.getElementById('app-url-panel');
            const appUrlInput = document.getElementById('app-url-input');
            const appIframe = document.getElementById('app-iframe');
            const appLoading = document.getElementById('app-loading');
            const appEmpty = document.getElementById('app-empty');
            const appFrameContainer = document.getElementById('app-frame-container');

            if (!appIframe || !appUrlInput || !appFrameContainer) {
                console.error('[ArtifactsLoader] Required app UI elements not found');
                return;
            }

            // Show URL panel
            if (appUrlPanel) {
                appUrlPanel.style.display = 'block';
            }

            // Set the URL in the input field
            appUrlInput.value = appUrl;

            // Show loading state
            if (appLoading) appLoading.style.display = 'block';
            if (appEmpty) appEmpty.style.display = 'none';
            appFrameContainer.style.display = 'none';

            // Set up iframe load handlers
            let hasLoaded = false;
            let timeoutId = null;

            appIframe.onload = function() {
                hasLoaded = true;
                clearTimeout(timeoutId);

                if (appLoading) appLoading.style.display = 'none';
                appFrameContainer.style.display = 'flex';
            };

            appIframe.onerror = function(e) {
                console.error('[ArtifactsLoader] Error loading app iframe:', e);
                hasLoaded = true;
                clearTimeout(timeoutId);

                if (appLoading) appLoading.style.display = 'none';
                if (appEmpty) {
                    appEmpty.style.display = 'flex';
                    appEmpty.querySelector('.empty-state-text').textContent =
                        `Failed to load app from ${appUrl}. The server may not be running.`;
                }
            };

            // Set timeout
            timeoutId = setTimeout(() => {
                if (!hasLoaded) {
                    console.warn('[ArtifactsLoader] App iframe taking too long to load');
                    if (appLoading) appLoading.style.display = 'none';
                    appFrameContainer.style.display = 'flex';
                }
            }, 15000); // 15 second timeout

            // Load the app in the iframe
            appIframe.src = appUrl;

            // Set up refresh button
            const refreshBtn = document.getElementById('app-refresh-btn');
            if (refreshBtn) {
                refreshBtn.onclick = function() {
                    appIframe.src = appIframe.src; // Reload iframe
                };
            }

            // Set up restart server button
            const restartBtn = document.getElementById('app-restart-server-btn');
            if (restartBtn) {
                restartBtn.onclick = function() {
                    // TODO: Implement server restart logic
                    if (window.showToast) {
                        window.showToast('Server restart functionality coming soon', 'info');
                    }
                };
            }
        },

        /**
         * Load Tool Call History for a project
         * @param {number} projectId - The project ID
         */
        loadToolHistory: function(projectId) {
            
            const toolhistoryContainer = document.getElementById('toolhistory');
            const toolhistoryLoading = document.getElementById('toolhistory-loading');
            const toolhistoryEmpty = document.getElementById('toolhistory-empty');
            const toolhistoryList = document.getElementById('toolhistory-list');
            const toolFilter = document.getElementById('tool-filter');
            const refreshButton = document.getElementById('refresh-toolhistory');
            
            if (!toolhistoryContainer || !toolhistoryLoading || !toolhistoryEmpty || !toolhistoryList) {
                console.error('[ArtifactsLoader] Tool history UI elements not found');
                return;
            }
            
            // Function to fetch and display tool history
            const fetchToolHistory = (filterValue = '') => {
                // Show loading state
                toolhistoryLoading.style.display = 'block';
                toolhistoryEmpty.style.display = 'none';
                toolhistoryList.style.display = 'none';
                
                let url = `/projects/${projectId}/api/tool-call-history/`;
                if (filterValue) {
                    url += `?tool_name=${encodeURIComponent(filterValue)}`;
                }
                
                fetch(url, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': getCsrfToken(),
                    }
                })
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`HTTP error! status: ${response.status}`);
                    }
                    return response.json();
                })
                .then(data => {
                    toolhistoryLoading.style.display = 'none';
                    
                    if (data.tool_call_history && data.tool_call_history.length > 0) {
                        toolhistoryList.style.display = 'block';
                        toolhistoryEmpty.style.display = 'none';
                        
                        // Build the HTML for tool history items
                        let html = '';
                        data.tool_call_history.forEach(item => {
                            const date = new Date(item.created_at);
                            const formattedDate = date.toLocaleString();
                            const hasError = item.metadata && item.metadata.has_error;
                            
                            html += `
                                <div class="tool-history-item" style="background: #2a2a2a; border: 1px solid #333; border-radius: 8px; padding: 15px; margin-bottom: 15px;">
                                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                                        <h4 style="margin: 0; color: ${hasError ? '#ff6b6b' : '#8b5cf6'};">
                                            <i class="fas ${hasError ? 'fa-exclamation-circle' : 'fa-tools'}"></i> ${item.tool_name}
                                        </h4>
                                        <span style="color: #666; font-size: 0.875rem;">${formattedDate}</span>
                                    </div>
                                    ${item.tool_input && Object.keys(item.tool_input).length > 0 ? `
                                        <div style="margin-bottom: 10px;">
                                            <strong style="color: #999;">Input:</strong>
                                            <pre style="background: #1a1a1a; padding: 10px; border-radius: 4px; overflow-x: auto; margin-top: 5px; font-size: 0.875rem;">${JSON.stringify(item.tool_input, null, 2)}</pre>
                                        </div>
                                    ` : ''}
                                    <div>
                                        <strong style="color: #999;">Generated Content:</strong>
                                        <div style="background: #1a1a1a; padding: 10px; border-radius: 4px; margin-top: 5px; max-height: 300px; overflow-y: auto;">
                                            <pre style="white-space: pre-wrap; margin: 0; font-size: 0.875rem;">${item.generated_content}</pre>
                                        </div>
                                    </div>
                                </div>
                            `;
                        });
                        
                        toolhistoryList.innerHTML = html;
                        
                        // Add "Load More" button if there are more items
                        if (data.has_more) {
                            toolhistoryList.innerHTML += `
                                <div style="text-align: center; margin-top: 20px;">
                                    <button id="load-more-toolhistory" class="btn btn-primary" style="background: #8b5cf6; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer;">
                                        Load More
                                    </button>
                                </div>
                            `;
                            
                            // Add event listener for load more button
                            const loadMoreBtn = document.getElementById('load-more-toolhistory');
                            if (loadMoreBtn) {
                                loadMoreBtn.addEventListener('click', () => {
                                    const newOffset = data.offset + data.limit;
                                    fetchToolHistory(filterValue, newOffset);
                                });
                            }
                        }
                    } else {
                        toolhistoryList.style.display = 'none';
                        toolhistoryEmpty.style.display = 'block';
                    }
                })
                .catch(error => {
                    console.error('[ArtifactsLoader] Error loading tool history:', error);
                    toolhistoryLoading.style.display = 'none';
                    toolhistoryEmpty.style.display = 'block';
                    toolhistoryEmpty.innerHTML = `
                        <div class="empty-state-icon">
                            <i class="fas fa-exclamation-triangle"></i>
                        </div>
                        <div class="empty-state-text">
                            Error loading tool history: ${error.message}
                        </div>
                    `;
                });
            };
            
            // Initial load
            fetchToolHistory();
            
            // Add event listeners
            if (toolFilter) {
                let filterTimeout;
                toolFilter.addEventListener('input', (e) => {
                    clearTimeout(filterTimeout);
                    filterTimeout = setTimeout(() => {
                        fetchToolHistory(e.target.value);
                    }, 300);
                });
            }
            
            if (refreshButton) {
                refreshButton.addEventListener('click', () => {
                    fetchToolHistory(toolFilter ? toolFilter.value : '');
                });
            }
        },
        
        /**
         * Add a pending tool call to the history immediately
         * @param {string} toolName - The name of the tool being called
         * @param {object} toolInput - The input parameters for the tool
         * @returns {string} - The ID of the pending element
         */
        addPendingToolCall: function(toolName, toolInput) {
            
            const toolhistoryList = document.getElementById('toolhistory-list');
            const toolhistoryEmpty = document.getElementById('toolhistory-empty');
            
            if (!toolhistoryList) {
                console.warn('[ArtifactsLoader] Tool history list not found');
                return;
            }
            
            // Hide empty state
            if (toolhistoryEmpty) {
                toolhistoryEmpty.style.display = 'none';
            }
            
            // Make sure list is visible
            toolhistoryList.style.display = 'block';
            
            // Create a unique ID for this pending call
            const pendingId = `pending-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
            
            // Create the pending tool call HTML
            const pendingHtml = `
                <div id="${pendingId}" class="tool-history-item pending-tool-call" style="background: #2a2a2a; border: 1px solid #666; border-radius: 8px; padding: 15px; margin-bottom: 15px; opacity: 0.8;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                        <h4 style="margin: 0; color: #fbbf24;">
                            <i class="fas fa-spinner fa-spin"></i> ${toolName}
                        </h4>
                        <span style="color: #666; font-size: 0.875rem;">Executing...</span>
                    </div>
                    ${toolInput && Object.keys(toolInput).length > 0 ? `
                        <div style="margin-bottom: 10px;">
                            <strong style="color: #999;">Input:</strong>
                            <pre style="background: #1a1a1a; padding: 10px; border-radius: 4px; overflow-x: auto; margin-top: 5px; font-size: 0.875rem;">${JSON.stringify(toolInput, null, 2)}</pre>
                        </div>
                    ` : ''}
                    <div>
                        <strong style="color: #999;">Generated Content:</strong>
                        <div style="background: #1a1a1a; padding: 10px; border-radius: 4px; margin-top: 5px;">
                            <div style="color: #666; font-style: italic;">
                                <i class="fas fa-hourglass-half"></i> Waiting for response...
                            </div>
                        </div>
                    </div>
                </div>
            `;
            
            // Prepend to the list
            toolhistoryList.insertAdjacentHTML('afterbegin', pendingHtml);
            
            // Return the pending ID so it can be updated later
            return pendingId;
        },
        
        /**
         * Execute a ticket by sending a command to build the feature
         * @param {number} ticketId - The ID of the ticket to execute
         */
        executeTicket: function(ticketId) {

            // Find the ticket data
            const projectId = this.getCurrentProjectId();
            if (!projectId) {
                console.error('[ArtifactsLoader] No project ID found');
                if (window.showToast && typeof window.showToast === 'function') {
                    window.showToast('Unable to execute ticket: No project ID found', 'error');
                }
                return;
            }

            // Get the execute button to update its state
            const executeBtn = document.getElementById('ticket-modal-execute');
            const originalBtnHTML = executeBtn ? executeBtn.innerHTML : null;

            // Show loading state
            if (executeBtn) {
                executeBtn.disabled = true;
                executeBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Queueing...';
            }

            // Get conversation ID if available
            const conversationId = window.conversationId || null;

            // Queue the ticket for execution via API (Node endpoint returns { ok: true })
            fetch(`/api/projects/${projectId}/tickets/${ticketId}/queue`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': getCsrfToken()
                },
                credentials: 'same-origin',
                body: JSON.stringify({
                    conversation_id: conversationId
                })
            })
            .then(response => response.json())
            .then(data => {
                if (data.ok) {

                    // Show success feedback
                    if (executeBtn) {
                        executeBtn.innerHTML = '<i class="fas fa-check"></i> Queued!';
                        executeBtn.classList.add('success');

                        // Reset button after 2 seconds
                        setTimeout(() => {
                            executeBtn.innerHTML = originalBtnHTML;
                            executeBtn.disabled = false;
                            executeBtn.classList.remove('success');
                        }, 2000);
                    }

                    // Show toast notification
                    if (window.showToast && typeof window.showToast === 'function') {
                        window.showToast(`Ticket #${ticketId} has been queued for execution`, 'success');
                    }
                } else {
                    throw new Error(data.message || 'Failed to queue ticket');
                }
            })
            .catch(error => {
                console.error('[ArtifactsLoader] Error queueing ticket:', error);

                // Show error feedback
                if (executeBtn) {
                    executeBtn.innerHTML = '<i class="fas fa-times"></i> Failed';
                    executeBtn.classList.add('error');

                    // Reset button after 2 seconds
                    setTimeout(() => {
                        executeBtn.innerHTML = originalBtnHTML;
                        executeBtn.disabled = false;
                        executeBtn.classList.remove('error');
                    }, 2000);
                }

                // Show error notification
                if (window.showNotification && typeof window.showNotification === 'function') {
                    window.showNotification(`Failed to queue ticket: ${error.message}`, 'error');
                } else {
                    alert(`Failed to queue ticket: ${error.message}`);
                }
            });
        },

        /**
         * Show execution logs for a ticket in a side drawer
         * @param {number} ticketId - The ID of the ticket to show logs for
         */
        showTicketLogs: function(ticketId) {

            const projectId = this.getCurrentProjectId();
            if (!projectId) {
                console.error('[ArtifactsLoader] No project ID found');
                return;
            }

            // Create side drawer overlay
            const drawer = document.createElement('div');
            drawer.id = 'ticket-logs-drawer';
            drawer.className = 'logs-drawer-overlay';
            drawer.innerHTML = `
                <div class="logs-drawer">
                    <div class="logs-drawer-header">
                        <h3><i class="fas fa-terminal"></i> Ticket Details</h3>
                        <div class="logs-drawer-actions">
                            <button class="logs-drawer-refresh" title="Refresh">
                                <i class="fas fa-sync-alt"></i>
                            </button>
                            <button class="logs-drawer-close" title="Close">
                                <i class="fas fa-times"></i>
                            </button>
                        </div>
                    </div>
                    <div class="logs-drawer-tabs">
                        <button class="logs-tab-btn active" data-tab="logs">
                            <i class="fas fa-terminal"></i> Logs
                        </button>
                        <button class="logs-tab-btn" data-tab="tasks">
                            <i class="fas fa-list-check"></i> Tasks
                        </button>
                    </div>
                    <div class="logs-drawer-content">
                        <div id="logs-tab-content" class="tab-content-panel active">
                            <div class="logs-loading">
                                <i class="fas fa-spinner fa-spin"></i> Loading logs...
                            </div>
                        </div>
                        <div id="tasks-tab-content" class="tab-content-panel">
                            <div class="logs-loading">
                                <i class="fas fa-spinner fa-spin"></i> Loading tasks...
                            </div>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(drawer);

            // Add styles if not already present
            if (!document.getElementById('ticket-logs-styles')) {
                const style = document.createElement('style');
                style.id = 'ticket-logs-styles';
                style.textContent = `
                    .logs-drawer-overlay {
                        position: fixed;
                        top: 0;
                        left: 0;
                        right: 0;
                        bottom: 0;
                        background: rgba(0, 0, 0, 0.5);
                        z-index: 10001;
                        display: flex;
                        align-items: center;
                        justify-content: flex-end;
                        animation: fadeIn 0.2s ease;
                    }
                    .logs-drawer {
                        background: #1a1a1a;
                        width: 60%;
                        max-width: 900px;
                        height: 100%;
                        display: flex;
                        flex-direction: column;
                        box-shadow: -4px 0 20px rgba(0, 0, 0, 0.5);
                        animation: slideInRight 0.3s ease;
                    }
                    @keyframes slideInRight {
                        from { transform: translateX(100%); }
                        to { transform: translateX(0); }
                    }
                    .logs-drawer-header {
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        padding: 20px;
                        border-bottom: 1px solid #333;
                        background: #222;
                    }
                    .logs-drawer-header h3 {
                        margin: 0;
                        color: #fff;
                        font-size: 18px;
                        display: flex;
                        align-items: center;
                        gap: 10px;
                    }
                    .logs-drawer-tabs {
                        display: flex;
                        gap: 0;
                        background: #1a1a1a;
                        border-bottom: 1px solid #333;
                        padding: 0 20px;
                    }
                    .logs-tab-btn {
                        background: none;
                        border: none;
                        color: #999;
                        padding: 12px 20px;
                        cursor: pointer;
                        font-size: 14px;
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        border-bottom: 2px solid transparent;
                        transition: all 0.2s;
                    }
                    .logs-tab-btn:hover {
                        color: #fff;
                        background: rgba(255, 255, 255, 0.05);
                    }
                    .logs-tab-btn.active {
                        color: #4a9eff;
                        border-bottom-color: #4a9eff;
                    }
                    .tab-content-panel {
                        display: none;
                    }
                    .tab-content-panel.active {
                        display: block;
                    }
                    .logs-drawer-actions {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                    }
                    .logs-drawer-refresh,
                    .logs-drawer-close {
                        background: none;
                        border: none;
                        color: #999;
                        font-size: 20px;
                        cursor: pointer;
                        padding: 8px 12px;
                        transition: all 0.2s;
                        border-radius: 6px;
                    }
                    .logs-drawer-refresh:hover {
                        color: #4a9eff;
                        background: rgba(74, 158, 255, 0.1);
                    }
                    .logs-drawer-refresh:active {
                        transform: rotate(180deg);
                    }
                    .logs-drawer-refresh.refreshing {
                        animation: spin 1s linear infinite;
                    }
                    @keyframes spin {
                        from { transform: rotate(0deg); }
                        to { transform: rotate(360deg); }
                    }
                    .logs-drawer-close:hover {
                        color: #fff;
                    }
                    .logs-drawer-content {
                        flex: 1;
                        overflow-y: auto;
                        padding: 20px;
                        font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
                        font-size: 13px;
                        line-height: 1.6;
                    }
                    .logs-loading {
                        color: #999;
                        text-align: center;
                        padding: 40px;
                    }
                    .logs-section {
                        margin-bottom: 30px;
                        background: #0d0d0d;
                        border: 1px solid #333;
                        border-radius: 6px;
                        overflow: hidden;
                    }
                    .logs-section-header {
                        background: #1a1a1a;
                        padding: 12px 16px;
                        border-bottom: 1px solid #333;
                        color: #fff;
                        font-weight: 600;
                        display: flex;
                        align-items: center;
                        gap: 8px;
                    }
                    .logs-section-content {
                        padding: 16px;
                        color: #ddd;
                        white-space: pre-wrap;
                        word-wrap: break-word;
                    }
                    .log-command {
                        color: #4a9eff;
                        margin-bottom: 8px;
                    }
                    .log-output {
                        color: #9f9;
                        margin-left: 20px;
                    }
                    .log-error {
                        color: #f99;
                    }
                    .log-timestamp {
                        color: #888;
                        font-size: 11px;
                    }
                    .logs-empty {
                        text-align: center;
                        color: #666;
                        padding: 60px 20px;
                    }
                    .task-item {
                        background: #0d0d0d;
                        border: 1px solid #333;
                        border-radius: 6px;
                        padding: 16px;
                        margin-bottom: 12px;
                        display: flex;
                        align-items: flex-start;
                        gap: 12px;
                        transition: all 0.2s;
                    }
                    .task-item:hover {
                        border-color: #4a9eff;
                        background: #111;
                    }
                    .task-icon {
                        width: 24px;
                        height: 24px;
                        border-radius: 50%;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        flex-shrink: 0;
                        font-size: 12px;
                        margin-top: 2px;
                    }
                    .task-icon.pending {
                        background: rgba(156, 163, 175, 0.2);
                        color: #9ca3af;
                        border: 2px solid #4b5563;
                    }
                    .task-icon.in_progress {
                        background: rgba(59, 130, 246, 0.2);
                        color: #60a5fa;
                        border: 2px solid #3b82f6;
                    }
                    .task-icon.success {
                        background: rgba(16, 185, 129, 0.2);
                        color: #10b981;
                        border: 2px solid #10b981;
                    }
                    .task-icon.fail {
                        background: rgba(239, 68, 68, 0.2);
                        color: #ef4444;
                        border: 2px solid #ef4444;
                    }
                    .task-content {
                        flex: 1;
                    }
                    .task-name {
                        color: #fff;
                        font-weight: 600;
                        margin-bottom: 6px;
                        font-size: 14px;
                    }
                    .task-description {
                        color: #999;
                        font-size: 13px;
                        line-height: 1.5;
                    }
                    .task-status-badge {
                        display: inline-flex;
                        align-items: center;
                        gap: 6px;
                        padding: 4px 10px;
                        border-radius: 12px;
                        font-size: 11px;
                        font-weight: 600;
                        text-transform: uppercase;
                        letter-spacing: 0.5px;
                        margin-top: 8px;
                    }
                    .task-status-badge.pending {
                        background: rgba(156, 163, 175, 0.15);
                        color: #9ca3af;
                    }
                    .task-status-badge.in_progress {
                        background: rgba(59, 130, 246, 0.15);
                        color: #60a5fa;
                    }
                    .task-status-badge.success {
                        background: rgba(16, 185, 129, 0.15);
                        color: #10b981;
                    }
                    .task-status-badge.fail {
                        background: rgba(239, 68, 68, 0.15);
                        color: #ef4444;
                    }
                `;
                document.head.appendChild(style);
            }

            // Function to load/reload logs
            const loadLogs = () => {
                const content = drawer.querySelector('#logs-tab-content');
                const refreshBtn = drawer.querySelector('.logs-drawer-refresh');

                if (!content) {
                    console.error('[ArtifactsLoader] #logs-tab-content element not found at start of loadLogs');
                    return;
                }

                // Show loading state
                content.innerHTML = '<div class="logs-loading"><i class="fas fa-spinner fa-spin"></i> Loading logs...</div>';

                // Add refreshing animation
                if (refreshBtn) {
                    refreshBtn.classList.add('refreshing');
                }

                fetch(`/api/v1/project-tickets/${ticketId}/logs/`)
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
                    }
                    return response.json();
                })
                .then(data => {

                    // Update drawer header with ticket name
                    const header = drawer.querySelector('.logs-drawer-header h3');
                    if (header && data.ticket_name) {
                        header.innerHTML = `<i class="fas fa-terminal"></i> ${data.ticket_name} - Execution Logs`;
                    }

                    const content = drawer.querySelector('#logs-tab-content');
                    if (!content) {
                        console.error('[ArtifactsLoader] #logs-tab-content element not found');
                        if (refreshBtn) {
                            refreshBtn.classList.remove('refreshing');
                        }
                        return;
                    }

                    if (!data.commands || data.commands.length === 0) {
                        content.innerHTML = `
                            <div class="logs-empty">
                                <i class="fas fa-inbox" style="font-size: 48px; margin-bottom: 16px; opacity: 0.3;"></i>
                                <p>No execution logs available for this ticket yet.</p>
                                <p style="font-size: 12px; color: #555;">Logs will appear here after the ticket is executed.</p>
                            </div>
                        `;

                        // Remove refreshing animation
                        if (refreshBtn) {
                            refreshBtn.classList.remove('refreshing');
                        }
                        return;
                    }

                    let html = '';

                    // Helper function to escape HTML
                    const escapeHtml = (text) => {
                        if (!text) return '';
                        const div = document.createElement('div');
                        div.textContent = text;
                        return div.innerHTML;
                    };

                    // Show ticket notes if available
                    // if (data.ticket_notes) {
                    //     html += `
                    //         <div class="logs-section">
                    //             <div class="logs-section-header">
                    //                 <i class="fas fa-clipboard-list"></i> Execution Summary
                    //             </div>
                    //             <div class="logs-section-content">${escapeHtml(data.ticket_notes)}</div>
                    //         </div>
                    //     `;
                    // }

                    // Show command history
                    data.commands.forEach((cmd, index) => {
                        const timestamp = new Date(cmd.created_at).toLocaleString();
                        html += `
                            <div class="logs-section">
                                <div class="logs-section-header">
                                    <i class="fas fa-terminal"></i> Command ${index + 1}
                                    <span class="log-timestamp" style="margin-left: auto;">${timestamp}</span>
                                </div>
                                <div class="logs-section-content">
                                    <div class="log-command">$ ${escapeHtml(cmd.command)}</div>
                                    ${cmd.output ? `<div class="log-output">${escapeHtml(cmd.output)}</div>` : '<div class="log-output" style="color: #666;">(no output)</div>'}
                                </div>
                            </div>
                        `;
                    });

                    content.innerHTML = html;

                    // Remove refreshing animation
                    if (refreshBtn) {
                        refreshBtn.classList.remove('refreshing');
                    }
                })
                .catch(error => {
                    console.error('[ArtifactsLoader] Error fetching logs:', error);
                    const content = drawer.querySelector('#logs-tab-content');
                    if (content) {
                        content.innerHTML = `
                            <div class="logs-empty">
                                <i class="fas fa-exclamation-triangle" style="font-size: 48px; margin-bottom: 16px; color: #f99;"></i>
                                <p class="log-error">Failed to load execution logs</p>
                                <p style="font-size: 12px; color: #888;">${error.message}</p>
                            </div>
                        `;
                    }

                    // Remove refreshing animation
                    if (refreshBtn) {
                        refreshBtn.classList.remove('refreshing');
                    }
                });
            };

            // Function to load/reload tasks
            const loadTasks = () => {
                const tasksContent = drawer.querySelector('#tasks-tab-content');
                const refreshBtn = drawer.querySelector('.logs-drawer-refresh');

                if (!tasksContent) {
                    console.error('[ArtifactsLoader] #tasks-tab-content element not found');
                    if (refreshBtn) {
                        refreshBtn.classList.remove('refreshing');
                    }
                    return;
                }

                if (refreshBtn) {
                    refreshBtn.classList.add('refreshing');
                }

                tasksContent.innerHTML = '<div class="logs-loading"><i class="fas fa-spinner fa-spin"></i> Loading tasks...</div>';

                fetch(`/api/v1/project-tickets/${ticketId}/tasks/`)
                    .then(response => {
                        if (!response.ok) {
                            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
                        }
                        return response.json();
                    })
                    .then(data => {

                        if (!data.tasks || data.tasks.length === 0) {
                            tasksContent.innerHTML = '<div class="logs-empty"><i class="fas fa-info-circle" style="font-size: 32px; margin-bottom: 12px; color: #888;"></i><p>No tasks defined for this ticket yet.</p></div>';
                            if (refreshBtn) {
                                refreshBtn.classList.remove('refreshing');
                            }
                            return;
                        }

                        let html = '';
                        data.tasks.forEach(task => {
                            const statusIcon = {
                                'pending': '○',
                                'in_progress': '◐',
                                'success': '✓',
                                'fail': '✗'
                            }[task.status] || '○';

                            const escapedName = (task.name || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                            const escapedDescription = (task.description || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');

                            html += `
                                <div class="task-item">
                                    <div class="task-icon ${task.status}">${statusIcon}</div>
                                    <div class="task-content">
                                        <div class="task-name">${escapedName}</div>
                                        ${escapedDescription ? `<div class="task-description">${escapedDescription}</div>` : ''}
                                        <span class="task-status-badge ${task.status}">${task.status.replace('_', ' ')}</span>
                                    </div>
                                </div>
                            `;
                        });

                        tasksContent.innerHTML = html;

                        if (refreshBtn) {
                            refreshBtn.classList.remove('refreshing');
                        }
                    })
                    .catch(error => {
                        console.error('[ArtifactsLoader] Error loading tasks:', error);
                        if (tasksContent) {
                            tasksContent.innerHTML = `
                                <div class="logs-empty">
                                    <i class="fas fa-exclamation-triangle" style="font-size: 48px; margin-bottom: 16px; color: #f99;"></i>
                                    <p class="log-error">Failed to load tasks</p>
                                    <p style="font-size: 12px; color: #888;">${error.message}</p>
                                </div>
                            `;
                        }

                        if (refreshBtn) {
                            refreshBtn.classList.remove('refreshing');
                        }
                    });
            };

            // Tab switching logic
            drawer.querySelectorAll('.logs-tab-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const tab = btn.dataset.tab;

                    // Update active states
                    drawer.querySelectorAll('.logs-tab-btn').forEach(b => b.classList.remove('active'));
                    drawer.querySelectorAll('.tab-content-panel').forEach(p => p.classList.remove('active'));
                    btn.classList.add('active');

                    const tabContent = drawer.querySelector(`#${tab}-tab-content`);
                    if (tabContent) {
                        tabContent.classList.add('active');
                    } else {
                        console.error(`[ArtifactsLoader] Tab content #${tab}-tab-content not found`);
                    }

                    // Load tasks when switching to tasks tab for the first time
                    if (tab === 'tasks') {
                        const tasksContent = drawer.querySelector('#tasks-tab-content');
                        if (tasksContent && (!tasksContent.hasChildNodes() || tasksContent.innerHTML.trim() === '')) {
                            loadTasks();
                        }
                    }
                });
            });

            // Close button handler
            drawer.querySelector('.logs-drawer-close').addEventListener('click', () => {
                drawer.style.animation = 'fadeOut 0.2s ease';
                drawer.querySelector('.logs-drawer').style.animation = 'slideOutRight 0.3s ease';
                setTimeout(() => drawer.remove(), 300);
            });

            // Refresh button handler - updated to work with both tabs
            const refreshBtn = drawer.querySelector('.logs-drawer-refresh');
            if (refreshBtn) {
                refreshBtn.addEventListener('click', () => {
                    const activeTabBtn = drawer.querySelector('.logs-tab-btn.active');
                    if (!activeTabBtn) {
                        console.error('[ArtifactsLoader] No active tab button found');
                        return;
                    }
                    const activeTab = activeTabBtn.dataset.tab;

                    if (activeTab === 'logs') {
                        loadLogs();
                    } else if (activeTab === 'tasks') {
                        loadTasks();
                    }
                });
            }

            // Click outside to close
            drawer.addEventListener('click', (e) => {
                if (e.target === drawer) {
                    drawer.querySelector('.logs-drawer-close').click();
                }
            });

            // Initial load - wait for DOM to be ready
            setTimeout(() => loadLogs(), 100);
        },

        /**
         * Download file content as PDF
         * @param {number} projectId - The ID of the current project
         * @param {string} title - The title of the document
         * @param {string} content - The markdown content
         */
        downloadFileAsPDF: async function(projectId, title, content) {
            try {
                await ensurePdfExportLibraries();
            } catch (error) {
                alert(error.message);
                return;
            }
            
            // Check if jsPDF is available
            if (typeof window.jspdf === 'undefined' || typeof window.jspdf.jsPDF === 'undefined') {
                console.error('[ArtifactsLoader] jsPDF library not loaded');
                alert('PDF generation library not loaded. Please refresh the page and try again.');
                return;
            }

            // Preferred path: render the actual formatted HTML (tables, code blocks,
            // headings) to the PDF via html2canvas, on a print-friendly white sheet.
            // Falls through to the legacy text-only walker if html2canvas is missing.
            if (typeof window.html2canvas === 'function') {
                const { jsPDF } = window.jspdf;
                const html = (typeof marked !== 'undefined') ? marked.parse(content || '') : (content || '');
                const holder = document.createElement('div');
                holder.id = 'lfg-pdf-holder';
                holder.style.cssText = 'position:fixed;left:-99999px;top:0;width:800px;background:#ffffff;color:#111827;padding:32px;box-sizing:border-box;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.6;';
                holder.innerHTML = '<h1 style="font-size:24px;margin:0 0 16px;">' + String(title || 'Document').replace(/[<>&]/g, '') + '</h1>' + html;
                const pstyle = document.createElement('style');
                pstyle.textContent = '#lfg-pdf-holder,#lfg-pdf-holder *{color:#111827 !important;} #lfg-pdf-holder a{color:#4f46e5 !important;} #lfg-pdf-holder h1,#lfg-pdf-holder h2,#lfg-pdf-holder h3{margin-top:1.2em;line-height:1.25;} #lfg-pdf-holder table{border-collapse:collapse;width:100%;margin:12px 0;} #lfg-pdf-holder th,#lfg-pdf-holder td{border:1px solid #d1d5db;padding:6px 10px;text-align:left;font-size:13px;vertical-align:top;} #lfg-pdf-holder th{background:#f3f4f6 !important;} #lfg-pdf-holder pre{background:#f6f8fa !important;border:1px solid #e5e7eb;border-radius:6px;padding:12px;white-space:pre-wrap;word-wrap:break-word;font-size:12px;} #lfg-pdf-holder code{background:#f3f4f6 !important;padding:1px 4px;border-radius:4px;font-size:12px;} #lfg-pdf-holder pre code{background:none !important;padding:0;} #lfg-pdf-holder img{max-width:100%;} #lfg-pdf-holder hr{border:none;border-top:1px solid #e5e7eb;margin:16px 0;}';
                document.head.appendChild(pstyle);
                document.body.appendChild(holder);

                const overlay = document.createElement('div');
                overlay.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;';
                overlay.innerHTML = '<div style="background:#fff;color:#111;padding:14px 24px;border-radius:8px;font-family:Arial;">Generating PDF…</div>';
                document.body.appendChild(overlay);
                const cleanup = () => [holder, pstyle, overlay].forEach(n => { if (n && n.parentNode) n.parentNode.removeChild(n); });

                try {
                    await window.mermaidRendererReady;
                    await window.prepareMermaidForExport?.(holder);
                } catch (error) {
                    cleanup();
                    alert('Unable to prepare diagrams for PDF. Please retry.');
                    return;
                }

                // Keep page-sized diagrams together instead of cutting through their nodes.
                const holderRect = holder.getBoundingClientRect();
                const diagramBounds = [...holder.querySelectorAll('.lfg-diagram')].map(el => {
                    const rect = el.getBoundingClientRect();
                    return { top: rect.top - holderRect.top, bottom: rect.bottom - holderRect.top };
                });
                window.html2canvas(holder, { scale: 2, backgroundColor: '#ffffff', useCORS: true, windowWidth: 800 }).then((canvas) => {
                    try {
                        const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
                        const pageW = 210, pageH = 297, margin = 12;
                        const headerH = 14;  // top band: doc title
                        const footerH = 12;  // bottom band: page number
                        const contentW = pageW - margin * 2;
                        const contentTop = headerH;
                        const contentH = pageH - headerH - footerH; // mm available per page
                        const pxPerMm = canvas.width / contentW;    // horizontal scale (image fills content width)
                        const pageContentPx = Math.floor(contentH * pxPerMm);
                        const headerTitle = String(title || 'Document');
                        const srcCtx = canvas.getContext('2d');

                        // Find a page break near `ideal` that lands on a blank (all-white)
                        // row, so text lines / code rows aren't sliced in half. Searches
                        // upward within a window; falls back to a hard cut if none found.
                        const searchPx = Math.floor(pageContentPx * 0.28);
                        function findBreak(start, ideal) {
                            const top = Math.max(start + Math.floor(pageContentPx * 0.5), ideal - searchPx);
                            const winH = ideal - top;
                            if (winH <= 0) return ideal;
                            let data;
                            try { data = srcCtx.getImageData(0, top, canvas.width, winH).data; } catch (e) { return ideal; }
                            for (let y = winH - 1; y >= 0; y--) {
                                let blank = true;
                                const base = y * canvas.width * 4;
                                for (let x = 0; x < canvas.width; x += 4) {
                                    const i = base + x * 4;
                                    if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) { blank = false; break; }
                                }
                                if (blank) return top + y;
                            }
                            return ideal; // no clean row → accept the cut
                        }

                        // Pass 1: compute page slices (variable heights, breaking on blank rows).
                        const slices = [];
                        const scale = canvas.width / holderRect.width;
                        const diagrams = diagramBounds.map(rect => ({ top: Math.floor(rect.top * scale), bottom: Math.ceil(rect.bottom * scale) }));
                        let cursor = 0;
                        while (cursor < canvas.height) {
                            let h;
                            if (cursor + pageContentPx >= canvas.height) {
                                h = canvas.height - cursor;
                            } else {
                                const brk = findBreak(cursor, cursor + pageContentPx);
                                h = brk - cursor;
                                if (h < pageContentPx * 0.4) h = pageContentPx; // avoid near-empty pages
                            }
                            const crossing = diagrams.find(rect => rect.top > cursor && rect.top < cursor + h && rect.bottom > cursor + h && rect.bottom - rect.top <= pageContentPx);
                            if (crossing) h = crossing.top - cursor;
                            slices.push({ y: cursor, h });
                            cursor += h;
                        }
                        const totalPages = slices.length;

                        // Pass 2: render each slice with header + footer.
                        slices.forEach((s, idx) => {
                            const pageCanvas = document.createElement('canvas');
                            pageCanvas.width = canvas.width;
                            pageCanvas.height = s.h;
                            const pctx = pageCanvas.getContext('2d');
                            pctx.fillStyle = '#ffffff';
                            pctx.fillRect(0, 0, pageCanvas.width, s.h);
                            pctx.drawImage(canvas, 0, s.y, canvas.width, s.h, 0, 0, canvas.width, s.h);
                            const sliceData = pageCanvas.toDataURL('image/jpeg', 0.92);
                            const sliceHmm = s.h / pxPerMm;

                            if (idx > 0) pdf.addPage();

                            pdf.setFont('helvetica', 'bold');
                            pdf.setFontSize(9);
                            pdf.setTextColor(120, 120, 130);
                            pdf.text(pdf.splitTextToSize(headerTitle, contentW)[0], margin, headerH - 4);
                            pdf.setDrawColor(226, 232, 240);
                            pdf.line(margin, headerH - 1, pageW - margin, headerH - 1);

                            pdf.addImage(sliceData, 'JPEG', margin, contentTop + 1, contentW, sliceHmm);

                            pdf.setDrawColor(226, 232, 240);
                            pdf.line(margin, pageH - footerH + 2, pageW - margin, pageH - footerH + 2);
                            pdf.setFont('helvetica', 'normal');
                            pdf.setFontSize(9);
                            pdf.setTextColor(120, 120, 130);
                            pdf.text('Page ' + (idx + 1) + ' of ' + totalPages, pageW / 2, pageH - footerH + 8, { align: 'center' });
                        });
                        pdf.save(String(title || 'document').replace(/[^a-z0-9]/gi, '_').toLowerCase() + '.pdf');
                    } catch (e) { console.error('[ArtifactsLoader] PDF error', e); alert('Error generating PDF: ' + e.message); }
                    cleanup();
                }).catch((e) => { console.error('[ArtifactsLoader] html2canvas error', e); alert('Error generating PDF: ' + e.message); cleanup(); });
                return;
            }

            // Create progress indicator
            const progressOverlay = document.createElement('div');
            progressOverlay.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0, 0, 0, 0.5);
                display: flex;
                align-items: center;
                justify-content: center;
                z-index: 10000;
            `;
            
            const progressContent = document.createElement('div');
            progressContent.style.cssText = `
                background: white;
                padding: 30px;
                border-radius: 8px;
                text-align: center;
                box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
            `;
            progressContent.innerHTML = `
                <div style="margin-bottom: 15px;">
                    <div class="spinner" style="border: 3px solid #f3f3f3; border-top: 3px solid #3498db; border-radius: 50%; width: 40px; height: 40px; animation: spin 1s linear infinite; margin: 0 auto;"></div>
                </div>
                <div style="color: #333; font-family: Arial, sans-serif;">Generating PDF...</div>
            `;
            
            // Add spinner animation
            const style = document.createElement('style');
            style.textContent = `
                @keyframes spin {
                    0% { transform: rotate(0deg); }
                    100% { transform: rotate(360deg); }
                }
            `;
            document.head.appendChild(style);
            
            progressOverlay.appendChild(progressContent);
            document.body.appendChild(progressOverlay);
            
            // Use setTimeout to allow the progress indicator to render
            setTimeout(() => {
                try {
                    // Initialize jsPDF
                    const { jsPDF } = window.jspdf;
                    const doc = new jsPDF({
                        orientation: 'portrait',
                        unit: 'mm',
                        format: 'a4'
                    });
                    
                    // Parse markdown to plain text and HTML structure
                    const htmlContent = typeof marked !== 'undefined' ? marked.parse(content) : content;
                    
                    // Create temporary div to parse HTML
                    const tempDiv = document.createElement('div');
                    tempDiv.innerHTML = htmlContent;
                    
                    // Define margins and spacing
                    const leftMargin = 20;
                    const rightMargin = 20;
                    const topMargin = 25;  // Header space
                    const bottomMargin = 20;  // Footer space  
                    const pageWidth = 210 - leftMargin - rightMargin;
                    const pageHeight = 297;
                    const maxY = pageHeight - bottomMargin;
                    let currentY = topMargin;
                    let pageNumber = 1;
                    
                    // Function to check if we need a new page
                    const checkNewPage = (additionalHeight = 10) => {
                        if (currentY + additionalHeight > maxY) {
                            addPageNumber();
                            doc.addPage();
                            currentY = topMargin;
                            pageNumber++;
                            return true;
                        }
                        return false;
                    };
                    
                    // Function to add page number
                    const addPageNumber = () => {
                        doc.setFontSize(10);
                        doc.setTextColor(100, 100, 100);
                        const pageNumText = `Page ${pageNumber}`;
                        const textWidth = doc.getTextWidth(pageNumText);
                        doc.text(pageNumText, (210 - textWidth) / 2, pageHeight - 10);
                        doc.setTextColor(0, 0, 0); // Reset to black
                    };
                    
                    // Add title
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(24);
                    doc.setTextColor(0, 0, 0);
                    const titleLines = doc.splitTextToSize(title, pageWidth);
                    titleLines.forEach(line => {
                        checkNewPage();
                        doc.text(line, leftMargin, currentY);
                        currentY += 10;
                    });
                    currentY += 15; // Extra space after title
                    
                    // Process content
                    const processNode = (node) => {
                        if (node.nodeType === Node.TEXT_NODE) {
                            const text = node.textContent.trim();
                            if (text) {
                                doc.setFont('helvetica', 'normal');
                                doc.setFontSize(11);
                                const lines = doc.splitTextToSize(text, pageWidth);
                                lines.forEach(line => {
                                    checkNewPage();
                                    doc.text(line, leftMargin, currentY);
                                    currentY += 6;
                                });
                            }
                        } else if (node.nodeType === Node.ELEMENT_NODE) {
                            const tagName = node.tagName.toLowerCase();
                            
                            switch (tagName) {
                                case 'h1':
                                case 'h2':
                                case 'h3':
                                case 'h4':
                                case 'h5':
                                case 'h6':
                                    currentY += 8; // Space before heading
                                    const headingSize = 20 - (parseInt(tagName.charAt(1)) * 2);
                                    doc.setFont('helvetica', 'bold');
                                    doc.setFontSize(headingSize);
                                    const headingLines = doc.splitTextToSize(node.textContent.trim(), pageWidth);
                                    headingLines.forEach(line => {
                                        checkNewPage();
                                        doc.text(line, leftMargin, currentY);
                                        currentY += headingSize * 0.4;
                                    });
                                    currentY += 6; // Space after heading
                                    doc.setFont('helvetica', 'normal');
                                    break;
                                    
                                case 'p':
                                    node.childNodes.forEach(child => processNode(child));
                                    currentY += 8; // Paragraph spacing
                                    break;
                                    
                                case 'ul':
                                case 'ol':
                                    currentY += 4; // Space before list
                                    Array.from(node.children).forEach((li, index) => {
                                        checkNewPage();
                                        const bullet = tagName === 'ol' ? `${index + 1}. ` : '• ';
                                        doc.setFont('helvetica', 'normal');
                                        doc.setFontSize(11);
                                        const text = li.textContent.trim();
                                        const bulletWidth = doc.getTextWidth(bullet);
                                        
                                        // Add bullet
                                        doc.text(bullet, leftMargin + 5, currentY);
                                        
                                        // Add text with indent
                                        const lines = doc.splitTextToSize(text, pageWidth - 10);
                                        lines.forEach((line, lineIndex) => {
                                            if (lineIndex > 0) {
                                                checkNewPage();
                                            }
                                            doc.text(line, leftMargin + 5 + bulletWidth, currentY);
                                            currentY += 6;
                                        });
                                        currentY += 2; // Space between list items
                                    });
                                    currentY += 4; // Space after list
                                    break;
                                    
                                case 'br':
                                    currentY += 6;
                                    break;
                                    
                                case 'strong':
                                case 'b':
                                    doc.setFont('helvetica', 'bold');
                                    node.childNodes.forEach(child => processNode(child));
                                    doc.setFont('helvetica', 'normal');
                                    break;
                                    
                                case 'em':
                                case 'i':
                                    doc.setFont('helvetica', 'italic');
                                    node.childNodes.forEach(child => processNode(child));
                                    doc.setFont('helvetica', 'normal');
                                    break;
                                    
                                case 'code':
                                    doc.setFont('courier', 'normal');
                                    doc.setFontSize(10);
                                    const codeText = node.textContent.trim();
                                    const codeLines = doc.splitTextToSize(codeText, pageWidth - 10);
                                    codeLines.forEach(line => {
                                        checkNewPage();
                                        doc.text(line, leftMargin + 5, currentY);
                                        currentY += 5;
                                    });
                                    doc.setFont('helvetica', 'normal');
                                    doc.setFontSize(11);
                                    break;
                                    
                                case 'pre':
                                    currentY += 4;
                                    doc.setFont('courier', 'normal');
                                    doc.setFontSize(9);
                                    const preText = node.textContent;
                                    const preLines = preText.split('\n');
                                    preLines.forEach(line => {
                                        const wrappedLines = doc.splitTextToSize(line || ' ', pageWidth - 10);
                                        wrappedLines.forEach(wrappedLine => {
                                            checkNewPage();
                                            doc.text(wrappedLine, leftMargin + 5, currentY);
                                            currentY += 5;
                                        });
                                    });
                                    doc.setFont('helvetica', 'normal');
                                    doc.setFontSize(11);
                                    currentY += 4;
                                    break;
                                    
                                case 'table':
                                    currentY += 8; // Space before table
                                    
                                    // Extract table data first
                                    const rows = node.querySelectorAll('tr');
                                    const tableRows = [];
                                    let maxColumns = 0;
                                    
                                    // Process all rows to get data and find max columns
                                    rows.forEach((row) => {
                                        const cells = row.querySelectorAll('td, th');
                                        const rowData = [];
                                        cells.forEach(cell => {
                                            rowData.push(cell.textContent.trim());
                                        });
                                        if (rowData.length > maxColumns) {
                                            maxColumns = rowData.length;
                                        }
                                        tableRows.push({
                                            data: rowData,
                                            isHeader: row.querySelector('th') !== null || row.parentElement.tagName === 'THEAD'
                                        });
                                    });
                                    
                                    if (tableRows.length > 0 && maxColumns > 0) {
                                        // Calculate column widths
                                        const totalTableWidth = pageWidth;
                                        const columnWidth = totalTableWidth / maxColumns;
                                        const cellPadding = 3;
                                        
                                        // Draw the table
                                        doc.setFontSize(9);
                                        
                                        // First, calculate all row heights
                                        const rowHeights = [];
                                        tableRows.forEach((row) => {
                                            let maxHeight = 10; // minimum row height
                                            row.data.forEach((cellText) => {
                                                const cellTextLines = doc.splitTextToSize(cellText, columnWidth - (cellPadding * 2));
                                                const cellHeight = cellTextLines.length * 4 + 6;
                                                if (cellHeight > maxHeight) {
                                                    maxHeight = cellHeight;
                                                }
                                            });
                                            rowHeights.push(maxHeight);
                                        });
                                        
                                        // Calculate total table height
                                        const totalTableHeight = rowHeights.reduce((sum, height) => sum + height, 0);
                                        
                                        // Check if entire table fits on current page
                                        if (checkNewPage(totalTableHeight + 10)) {
                                            currentY += 10; // Add some space at top of new page
                                        }
                                        
                                        const tableStartY = currentY;
                                        
                                        // Draw table
                                        tableRows.forEach((row, rowIndex) => {
                                            const rowHeight = rowHeights[rowIndex];
                                            const rowY = currentY;
                                            
                                            // Draw background for entire row first
                                            if (row.isHeader) {
                                                doc.setFillColor(66, 66, 66);
                                                doc.rect(leftMargin, rowY, totalTableWidth, rowHeight, 'F');
                                            } else if (rowIndex % 2 === 1) {
                                                doc.setFillColor(245, 245, 245);
                                                doc.rect(leftMargin, rowY, totalTableWidth, rowHeight, 'F');
                                            }
                                            
                                            // Draw cells
                                            row.data.forEach((cellText, colIndex) => {
                                                const cellX = leftMargin + (colIndex * columnWidth);
                                                
                                                // Set font style
                                                if (row.isHeader) {
                                                    doc.setFont('helvetica', 'bold');
                                                    doc.setTextColor(255, 255, 255);
                                                } else {
                                                    doc.setFont('helvetica', 'normal');
                                                    doc.setTextColor(0, 0, 0);
                                                }
                                                
                                                // Split text to fit in cell
                                                const cellTextLines = doc.splitTextToSize(cellText, columnWidth - (cellPadding * 2));
                                                
                                                // Draw text vertically centered in cell
                                                const textStartY = rowY + ((rowHeight - (cellTextLines.length * 4)) / 2) + 4;
                                                cellTextLines.forEach((line, lineIndex) => {
                                                    doc.text(line, cellX + cellPadding, textStartY + (lineIndex * 4));
                                                });
                                                
                                                // Draw vertical cell border
                                                if (colIndex < row.data.length - 1) {
                                                    doc.setDrawColor(200, 200, 200);
                                                    doc.setLineWidth(0.1);
                                                    doc.line(cellX + columnWidth, rowY, cellX + columnWidth, rowY + rowHeight);
                                                }
                                            });
                                            
                                            // Draw horizontal border after row
                                            doc.setDrawColor(200, 200, 200);
                                            doc.setLineWidth(0.1);
                                            doc.line(leftMargin, rowY + rowHeight, leftMargin + totalTableWidth, rowY + rowHeight);
                                            
                                            // Reset text color
                                            doc.setTextColor(0, 0, 0);
                                            
                                            // Move to next row
                                            currentY += rowHeight;
                                        });
                                        
                                        // Draw outer table border
                                        doc.setDrawColor(0, 0, 0);
                                        doc.setLineWidth(0.3);
                                        doc.rect(leftMargin, tableStartY, totalTableWidth, totalTableHeight, 'S');
                                        
                                        doc.setFontSize(11); // Reset font size
                                    }
                                    
                                    currentY += 8; // Space after table
                                    break;
                                    
                                default:
                                    // Process children for other elements
                                    node.childNodes.forEach(child => processNode(child));
                            }
                        }
                    };
                    
                    // Process all content nodes
                    tempDiv.childNodes.forEach(node => processNode(node));
                    
                    // Add page number to last page
                    addPageNumber();
                    
                    // Remove progress indicator
                    document.body.removeChild(progressOverlay);
                    document.head.removeChild(style);
                    
                    // Save the PDF
                    const fileName = `${title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.pdf`;
                    doc.save(fileName);
                    
                } catch (error) {
                    console.error('[ArtifactsLoader] Error generating PDF:', error);
                    alert('Error generating PDF: ' + error.message);
                    
                    // Clean up
                    if (progressOverlay.parentNode) {
                        document.body.removeChild(progressOverlay);
                    }
                    if (style.parentNode) {
                        document.head.removeChild(style);
                    }
                }
            }, 100); // Small delay to show progress indicator
        },

        /**
         * Read mode — lifts the already-rendered document out of the narrow side
         * panel and onto the main screen, with everything behind it dimmed.
         *
         * Clones the live DOM rather than re-parsing the markdown, so whatever is
         * on screen is exactly what you read, formatting and all. Closes on Escape,
         * on the backdrop, and on the close button. Restores focus and body scroll.
         */
        openReadMode: function(title) {
            // #viewer-markdown is the shared render target for every document type;
            // the PRD streaming pane is the fallback. Whichever is actually on
            // screen is what gets lifted, so this works for all docs, not one.
            const candidates = ['viewer-markdown', 'prd-streaming-content'];
            let source = null;
            for (const id of candidates) {
                const el = document.getElementById(id);
                if (el && el.offsetParent !== null && el.innerHTML.trim()) { source = el; break; }
            }
            if (!source) source = document.getElementById('viewer-markdown') || document.getElementById('prd-streaming-content');
            if (!source || !source.innerHTML.trim()) return;

            if (!title) {
                const h = document.querySelector('.viewer-title, #viewer-title, .artifact-title');
                title = (h && h.textContent.trim()) || (window.currentFileData && window.currentFileData.name) || 'Document';
            }

            document.getElementById('lfg-read-mode')?.remove();

            const isLight = document.documentElement.getAttribute('data-theme') === 'light';
            const surface = isLight ? '#ffffff' : '#161b22';
            const border  = isLight ? '#e2e8f0' : 'rgba(255,255,255,0.10)';
            const text    = isLight ? '#1e293b' : '#c9d1d9';
            const heading = isLight ? '#0f172a' : '#e6edf3';
            const muted   = isLight ? '#64748b' : '#8b949e';

            const overlay = document.createElement('div');
            overlay.id = 'lfg-read-mode';
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-modal', 'true');
            overlay.setAttribute('aria-label', title || 'Document');
            overlay.style.cssText =
                'position:fixed;inset:0;z-index:11000;display:flex;align-items:center;justify-content:center;' +
                'padding:clamp(16px,4vh,48px);background:rgba(2,6,23,0.72);backdrop-filter:blur(3px);' +
                'opacity:0;transition:opacity .16s ease;';

            overlay.innerHTML =
                '<div id="lfg-read-card" style="position:relative;display:flex;flex-direction:column;width:min(920px,100%);max-height:100%;' +
                    'background:' + surface + ';border:1px solid ' + border + ';border-radius:14px;overflow:hidden;' +
                    'box-shadow:0 40px 90px -30px rgba(2,6,23,0.6);transform:translateY(8px);transition:transform .16s ease;">' +
                  '<div style="display:flex;align-items:center;gap:12px;padding:14px 20px;border-bottom:1px solid ' + border + ';flex:0 0 auto;">' +
                    '<i class="fas fa-book-open" style="color:' + muted + ';font-size:13px;"></i>' +
                    '<span style="font-weight:600;font-size:14px;color:' + heading + ';flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
                      (title || 'Document') + '</span>' +
                    '<span style="font-size:11px;color:' + muted + ';white-space:nowrap;">Esc to close</span>' +
                    '<button id="lfg-read-close" aria-label="Close read mode" style="background:transparent;border:none;color:' + muted +
                      ';cursor:pointer;padding:4px 6px;font-size:15px;line-height:1;">&times;</button>' +
                  '</div>' +
                  '<div id="lfg-read-body" style="overflow-y:auto;padding:36px clamp(20px,5vw,56px) 56px;color:' + text + ';' +
                    'font-size:16px;line-height:1.75;"></div>' +
                '</div>';

            document.body.appendChild(overlay);
            overlay.querySelector('#lfg-read-body').appendChild(source.cloneNode(true));

            // Wider measure and comfortable spacing for reading, scoped to the modal.
            const style = document.createElement('style');
            style.id = 'lfg-read-mode-style';
            style.textContent =
                '#lfg-read-body h1{font-size:1.9em;margin:0 0 .5em;color:' + heading + ';}' +
                '#lfg-read-body h2{font-size:1.4em;margin:1.6em 0 .5em;color:' + heading + ';}' +
                '#lfg-read-body h3{font-size:1.15em;margin:1.4em 0 .4em;color:' + heading + ';}' +
                '#lfg-read-body p,#lfg-read-body li{font-size:16px;line-height:1.75;}' +
                '#lfg-read-body ul,#lfg-read-body ol{padding-left:1.4em;margin:.7em 0;}' +
                '#lfg-read-body li{margin:.35em 0;}' +
                '#lfg-read-body pre{overflow-x:auto;padding:14px 16px;border-radius:8px;border:1px solid ' + border + ';}' +
                '#lfg-read-body table{width:100%;border-collapse:collapse;margin:1em 0;display:block;overflow-x:auto;}' +
                '#lfg-read-body th,#lfg-read-body td{border:1px solid ' + border + ';padding:8px 12px;text-align:left;}' +
                '#lfg-read-body img{max-width:100%;height:auto;}';
            document.head.appendChild(style);

            const prevOverflow = document.body.style.overflow;
            const prevFocus = document.activeElement;
            document.body.style.overflow = 'hidden';

            function close() {
                document.removeEventListener('keydown', onKey);
                document.body.style.overflow = prevOverflow;
                overlay.style.opacity = '0';
                setTimeout(function() {
                    overlay.remove();
                    document.getElementById('lfg-read-mode-style')?.remove();
                    if (prevFocus && prevFocus.focus) prevFocus.focus();
                }, 160);
            }
            function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }

            overlay.addEventListener('click', function(e) { if (e.target === overlay) close(); });
            overlay.querySelector('#lfg-read-close').addEventListener('click', close);
            document.addEventListener('keydown', onKey);

            requestAnimationFrame(function() {
                overlay.style.opacity = '1';
                overlay.querySelector('#lfg-read-card').style.transform = 'translateY(0)';
                overlay.querySelector('#lfg-read-close').focus();
            });
        },

        copyToClipboard: function(text, contentType) {
            if (!text) {
                console.error('No text to copy');
                return;
            }

            // Use the Clipboard API if available
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text)
                    .then(() => {
                        // Show success message
                        const message = document.createElement('div');
                        message.style.cssText = `
                            position: fixed;
                            top: 20px;
                            right: 20px;
                            background: #28a745;
                            color: white;
                            padding: 12px 20px;
                            border-radius: 4px;
                            box-shadow: 0 2px 5px rgba(0,0,0,0.2);
                            z-index: 10000;
                            font-size: 14px;
                            animation: slideIn 0.3s ease-out;
                        `;
                        message.textContent = `${contentType || 'Content'} copied to clipboard!`;
                        document.body.appendChild(message);

                        // Remove the message after 3 seconds
                        setTimeout(() => {
                            message.style.animation = 'slideOut 0.3s ease-out';
                            setTimeout(() => document.body.removeChild(message), 300);
                        }, 3000);
                    })
                    .catch(err => {
                        console.error('Failed to copy text: ', err);
                        alert('Failed to copy to clipboard. Please try again.');
                    });
            } else {
                // Fallback for older browsers
                const textArea = document.createElement('textarea');
                textArea.value = text;
                textArea.style.position = 'fixed';
                textArea.style.left = '-9999px';
                document.body.appendChild(textArea);
                textArea.select();
                
                try {
                    document.execCommand('copy');
                    alert(`${contentType || 'Content'} copied to clipboard!`);
                } catch (err) {
                    console.error('Fallback copy failed: ', err);
                    alert('Failed to copy to clipboard. Please try again.');
                }
                
                document.body.removeChild(textArea);
            }
        },
        
        /**
         * Download content as Word document
         * @param {string} fileName - The name of the file (without extension)
         * @param {string} content - The markdown content
         */
        downloadAsDoc: function(fileName, content) {
            if (!content) {
                console.error('No content to download');
                return;
            }
            
            // Convert markdown to HTML for better formatting in Word
            let htmlContent = content;
            if (typeof marked !== 'undefined') {
                htmlContent = marked.parse(content);
            }
            
            // Create a blob with HTML content that Word can understand
            const html = `
                <html xmlns:o='urn:schemas-microsoft-com:office:office' 
                      xmlns:w='urn:schemas-microsoft-com:office:word' 
                      xmlns='http://www.w3.org/TR/REC-html40'>
                <head>
                    <meta charset='utf-8'>
                    <title>${fileName}</title>
                    <style>
                        body { font-family: Arial, sans-serif; line-height: 1.6; }
                        h1 { font-size: 24pt; font-weight: bold; }
                        h2 { font-size: 18pt; font-weight: bold; }
                        h3 { font-size: 14pt; font-weight: bold; }
                        p { margin: 10pt 0; }
                        pre { background: #f4f4f4; padding: 10pt; }
                        code { background: #f4f4f4; padding: 2pt 4pt; }
                    </style>
                </head>
                <body>
                    ${htmlContent}
                </body>
                </html>
            `;
            
            const blob = new Blob(['\ufeff', html], { 
                type: 'application/msword' 
            });
            
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${fileName}.doc`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            
            window.showToast('Document downloaded successfully', 'success');
        },
        
        /**
         * Download content as Markdown file
         * @param {string} fileName - The name of the file (without extension)
         * @param {string} content - The markdown content
         */
        downloadAsMarkdown: function(fileName, content) {
            if (!content) {
                console.error('No content to download');
                return;
            }
            
            const blob = new Blob([content], { type: 'text/markdown' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${fileName}.md`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            
            window.showToast('Markdown file downloaded successfully', 'success');
        },
        
        /**
         * Load File Browser for a project
         * @param {number} projectId - The project ID
         * @param {object} options - Optional settings
         * @param {string} options.openFileId - File ID to open after loading
         * @param {string} options.openFileName - File name to open after loading
         */
        loadFileBrowser: function(projectId, options = {}) {
            
            // Store project ID for use in file operations
            window.currentFileBrowserProjectId = projectId;
            window.DocumentGraph?.mount(projectId);
            window.DocumentSync?.mount(projectId);
            
            const fileBrowserContainer = document.getElementById('filebrowser');
            const fileBrowserMain = document.getElementById('filebrowser-main');
            const fileBrowserViewer = document.getElementById('filebrowser-viewer');
            const fileBrowserLoading = document.getElementById('filebrowser-loading');
            const fileBrowserEmpty = document.getElementById('filebrowser-empty');
            const fileBrowserList = document.getElementById('filebrowser-list');
            const fileBrowserPagination = document.getElementById('filebrowser-pagination');
            const fileSearch = document.getElementById('file-search');
            const fileTypeFilter = document.getElementById('file-type-filter');
            const fileEpicFilter = document.getElementById('file-epic-filter');
            const refreshButton = document.getElementById('refresh-filebrowser');
            
            // Viewer elements
            const viewerBack = document.getElementById('viewer-back');
            const viewerTitle = document.getElementById('viewer-title');
            const viewerMarkdown = document.getElementById('viewer-markdown');
            
            if (!fileBrowserContainer || !fileBrowserLoading || !fileBrowserEmpty || !fileBrowserList) {
                console.error('[ArtifactsLoader] File browser UI elements not found', {
                    container: !!fileBrowserContainer,
                    loading: !!fileBrowserLoading,
                    empty: !!fileBrowserEmpty,
                    list: !!fileBrowserList
                });
                return;
            }
            
            let currentPage = 1;
            let currentSearch = '';
            let currentType = '';
            let currentSort = 'updated_at';
            let currentOrder = 'desc';
            let currentEpic = '';   // '' = all, '__none__' = docs not linked to any epic
            let searchTimeout = null;
            const collapsedDocGroups = new Set();
            const displayDocumentName = (file, epic) => {
                const original = file.name || file.type_display || 'Untitled document';
                if (!epic?.epicName) return original;
                // Only remove a matching epic prefix/suffix; preserve distinctive titles.
                const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const epicPattern = epic.epicName.split(/[\s—–-]+/).filter(Boolean).map(escape).join('[\\s—–-]+');
                let name = original.replace(new RegExp('^' + epicPattern + '(?:[\\s—–:|-]+|$)', 'i'), '')
                    .replace(new RegExp('[\\s—–:|-]+' + epicPattern + '$', 'i'), '').trim();
                if (!name) name = file.type === 'page_preview' ? 'Preview' : original;
                return /^prd$/i.test(name) ? 'Requirements' : name;
            };

            
            // Function to fetch and display files
            const fetchFiles = (page = 1) => {
                // Keep the list on screen while it refreshes; the spinner is only for the
                // first load, so reopening the tab no longer blanks it for a moment.
                if (!fileBrowserList.children.length) {
                    fileBrowserLoading.style.display = 'block';
                    fileBrowserEmpty.style.display = 'none';
                    fileBrowserList.style.display = 'none';
                    fileBrowserPagination.style.display = 'none';
                }
                
                const params = new URLSearchParams({
                    page: page,
                    per_page: 10,
                    search: currentSearch,
                    type: currentType,
                    sort: currentSort,
                    order: currentOrder
                });
                
                fetch(`/projects/${projectId}/api/files/browser?${params}`, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': getCsrfToken(),
                    }
                })
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`HTTP error! status: ${response.status}`);
                    }
                    return response.json();
                })
                .then(data => {
                    fileBrowserLoading.style.display = 'none';
                    // LFG Desktop (Electron 33) misses a style update after this list is
                    // drawn and paints the whole window blank until something restyles the
                    // page. Restyle once on the next frame so it paints.
                    requestAnimationFrame(() => document.body.style.setProperty('--docs-repaint', String(Date.now())));

                    // Update filter options if first load
                    if (page === 1 && data.filters && data.filters.types) {
                        updateTypeFilterOptions(data.filters.types);
                    }
                    if (page === 1 && data.filters && data.filters.epics) {
                        updateEpicFilterOptions(data.filters.epics);
                    }

                    // Docs are LINKED to epics, never moved into them — so filtering
                    // by epic narrows the view without a doc ever leaving this list.
                    if (data.files) {
                        data.files = data.files.filter(f => f.type !== 'design_baseline' && (!currentType || f.type === currentType) && (!currentSearch || (f.name || "").toLowerCase().includes(currentSearch.toLowerCase())));
                        data.files.forEach(f => (f.epics || []).sort((a,b) => new Date(b.epicCreatedAt || 0) - new Date(a.epicCreatedAt || 0)));
                    }
                    if (data.files && currentEpic) {
                        data.files = currentEpic === '__none__'
                            ? data.files.filter(f => !(f.epics && f.epics.length))
                            : data.files.filter(f => (f.epics || []).some(e => e.epicId === currentEpic));
                    }

                    if (data.files && data.files.length > 0) {
                        fileBrowserList.style.display = 'block';
                        fileBrowserEmpty.style.display = 'none';
                        const tableHeader = document.getElementById('file-table-header');
                        if (tableHeader) {
                            tableHeader.style.display = 'grid';
                        } else {
                            console.error('[FileBrowser] Table header element not found');
                        }
                        
                        // Clear the list first
                        fileBrowserList.innerHTML = '';
                        
                        // Group headers, mirroring the ticket list's date/epic buckets, so
                        // "what belongs to this feature?" reads the same in both tabs.
                        const docEpicLabel = (f) => {
                            const es = f.epics || [];
                            if (!es.length) return 'No epic';
                            // When filtering to one epic, label by THAT epic — a doc can
                            // feed several, so picking the first would mislabel the group.
                            const e = (currentEpic && currentEpic !== '__none__'
                                ? es.find(x => x.epicId === currentEpic) : null) || es[0];
                            return (e.epicKey ? e.epicKey + ' · ' : '') + e.epicName;
                        };
                        const isDesign = f => f.type === 'page_preview';
                        data.files.sort((a, b) => {
                            if (isDesign(a) !== isDesign(b)) return isDesign(a) ? 1 : -1;
                            const al = docEpicLabel(a), bl = docEpicLabel(b);
                            if (al === bl) return 0;
                            if (al === 'No epic') return 1;
                            if (bl === 'No epic') return -1;
                            return (new Date(b.epics?.[0]?.epicCreatedAt || 0) - new Date(a.epics?.[0]?.epicCreatedAt || 0)) || bl.localeCompare(al, undefined, {numeric:true});
                        });
                        const folderHeader = (title, keyText, count, isEpic = false) => {
                            const header = document.createElement('summary');
                            header.className = 'lfg-doc-group';
                            header.innerHTML = '<svg class="document-group-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg><svg class="document-group-folder" viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 5.5a1 1 0 0 1 1-1h5l2 2h6a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z"/></svg>';
                            if (isEpic) {
                                const icon = header.querySelector('.document-group-folder');
                                icon.classList.add('document-group-epic');
                                icon.innerHTML = '<path d="m11.5 2-7 9h5l-1 7 7-10h-5z"/>';
                            }
                            const label = document.createElement('span');
                            label.className = 'document-group-name';
                            label.textContent = title;
                            const key = document.createElement('span');
                            key.className = 'document-group-key';
                            key.textContent = keyText || '';
                            const badge = document.createElement('span');
                            badge.className = 'document-group-count';
                            badge.textContent = String(count);
                            header.append(label, key, badge);
                            return header;
                        };
                        const uploads = data.files.filter(f => f.type === 'upload');
                        if (uploads.length) {
                            const folder = document.createElement('details');
                            folder.className = 'document-uploads-folder';
                            folder.open = !!currentSearch || currentType === 'upload' || collapsedDocGroups.has('uploads-root-open');
                            folder.addEventListener('toggle', () => {
                                if (folder.open) collapsedDocGroups.add('uploads-root-open');
                                else collapsedDocGroups.delete('uploads-root-open');
                            });
                            folder.append(folderHeader('Uploads', '', uploads.length));
                            const body = document.createElement('div');
                            body.className = 'document-group-files';
                            for (const file of uploads) {
                                const row = document.createElement('div');
                                row.className = 'file-list-item';
                                const icon = document.createElement('span');
                                icon.className = 'file-icon';
                                icon.innerHTML = '<i class="fas fa-paperclip" aria-hidden="true"></i>';
                                const link = document.createElement('a');
                                link.className = 'file-name';
                                link.textContent = file.name;
                                link.href = '/api/files/' + encodeURIComponent(file.id);
                                link.download = file.name;
                                link.title = 'Download ' + file.name;
                                row.append(icon, link);
                                body.append(row);
                            }
                            folder.append(body);
                            fileBrowserList.append(folder);
                        }
                        data.files = data.files.filter(f => f.type !== 'upload');
                        let designFolder = null;
                        if (data.files.some(isDesign)) {
                            designFolder = document.createElement('details');
                            designFolder.className = 'document-design-folder';
                            designFolder.open = !!currentSearch || !!currentType || collapsedDocGroups.has('design-root-open');
                            designFolder.addEventListener('toggle', () => {
                                if (designFolder.open) collapsedDocGroups.add('design-root-open');
                                else collapsedDocGroups.delete('design-root-open');
                            });
                            const summary = folderHeader('Design Previews', '', data.files.filter(isDesign).length);
                            designFolder.appendChild(summary);
                            fileBrowserList.appendChild(designFolder);
                        }
                        let curDocGroup = null;
                        let groupBody = null;
                        let groupCount = null;
                        let groupSize = 0;

                        data.files.forEach(file => {
                            const epic = (currentEpic && currentEpic !== '__none__'
                                ? file.epics?.find(e => e.epicId === currentEpic) : null) || file.epics?.[0];
                            const groupId = (isDesign(file) ? 'design:' : '') + (epic?.epicId || '__none__');
                            if (groupId !== curDocGroup) {
                                curDocGroup = groupId;
                                groupSize = 0;
                                const group = document.createElement('details');
                                group.className = 'document-epic-group';
                                group.open = !collapsedDocGroups.has(groupId) || !!currentSearch;
                                group.addEventListener('toggle', () => {
                                    if (group.open) collapsedDocGroups.delete(groupId);
                                    else collapsedDocGroups.add(groupId);
                                });
                                const hdr = folderHeader(epic?.epicName || 'Unassigned', epic?.epicKey, 0, true);
                                hdr.dataset.epicDrop = epic?.epicId || '';
                                groupCount = hdr.querySelector('.document-group-count');
                                groupBody = document.createElement('div');
                                groupBody.className = 'document-group-files';
                                group.append(hdr, groupBody);
                                (isDesign(file) ? designFolder : fileBrowserList).appendChild(group);
                            }
                            groupCount.textContent = String(++groupSize);
                            groupCount.setAttribute('aria-label', groupSize + ' documents on this page');
                            const icon = getFileIcon(file.type);
                            const typeClass = `file-type-${file.type}`;
                            
                            // Create the main container
                            const fileItem = document.createElement('div');
                            fileItem.className = `file-list-item ${typeClass}`;
                            fileItem.draggable = true;
                            fileItem.dataset.fileId = file.id;
                            fileItem.dataset.fileType = file.type;
                            fileItem.dataset.fileName = file.name;
                            fileItem.dataset.epicDrop = file.epics?.[0]?.epicId || '';
                            
                            // Create icon
                            const fileIcon = document.createElement('div');
                            fileIcon.className = 'file-icon';
                            fileIcon.innerHTML = `<i class="${icon}" aria-hidden="true"></i><span class="file-drag-handle" aria-hidden="true">⠿</span>`;
                            fileIcon.title = "Drag to an epic or into chat";
                            
                            // Create name element
                            const fileName = document.createElement('button');
                            fileName.type = 'button';
                            fileName.className = 'file-name';
                            fileName.textContent = displayDocumentName(file, epic);
                            fileName.title = file.name || fileName.textContent;
                            
                            // Which epics this doc feeds goes in the row's tooltip, not as
                            // extra chips — the type cell is a fixed grid column and chips
                            // overflowed it into the neighbouring column.
                            if ((file.epics || []).length) {
                                fileItem.title = 'Used by: ' + file.epics
                                    .map(e => (e.epicKey ? e.epicKey + ' · ' : '') + e.epicName)
                                    .join(', ');
                            }
                            
                            if (file.owner) fileName.title += ` — Created by ${file.owner}`;

                            // Create date cell
                            const fileDate = document.createElement('div');
                            fileDate.className = 'file-date-cell';
                            fileDate.textContent = formatRelativeTime(file.updated_at);
                            
                            // Create context menu button (three dots)
                            const contextMenuBtn = document.createElement('button');
                            contextMenuBtn.className = 'file-context-menu-btn';
                            contextMenuBtn.innerHTML = '<i class="fas fa-ellipsis-v"></i>';
                            contextMenuBtn.type = 'button';
                            contextMenuBtn.setAttribute('aria-label', 'Options for ' + (file.name || 'document'));

                            // Context menu click handler
                            contextMenuBtn.addEventListener('click', (e) => {
                                e.stopPropagation();
                                
                                // Remove any existing context menu
                                const existingMenu = document.querySelector('.file-context-dropdown');
                                if (existingMenu) {
                                    existingMenu.remove();
                                }
                                
                                // Create context menu
                                const contextMenu = document.createElement('div');
                                contextMenu.className = 'file-context-dropdown';
                                
                                // Get button position
                                const btnRect = contextMenuBtn.getBoundingClientRect();
                                const menuTop = btnRect.bottom + window.scrollY + 5;
                                const menuLeft = btnRect.right + window.scrollX - 160;
                                
                                contextMenu.style.cssText = `
                                    position: fixed;
                                    top: ${btnRect.bottom + 5}px;
                                    left: ${btnRect.right - 160}px;
                                    background: #2a2a2a;
                                    border: 1px solid #444;
                                    border-radius: 6px;
                                    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
                                    z-index: 1000;
                                    min-width: 150px;
                                    padding: 4px;
                                `;
                                
                                contextMenu.style.background = 'var(--card-bg, #fff)';
                                contextMenu.style.borderColor = 'var(--border-color, #ddd)';
                                contextMenu.style.color = 'var(--text-color, #263247)';
                                const addEpic = document.createElement('button');
                                addEpic.type = 'button';
                                addEpic.textContent = 'Add to epic';
                                addEpic.style.cssText = 'display:block;width:100%;padding:9px 12px;border:0;border-radius:4px;background:transparent;color:inherit;text-align:left;cursor:pointer;font:inherit;font-size:14px';
                                contextMenu.appendChild(addEpic);
                                addEpic.addEventListener('click', event => {
                                    event.stopPropagation();
                                    contextMenu.replaceChildren();
                                    contextMenu.style.width = '300px';
                                    contextMenu.style.left = Math.max(8, Math.min(btnRect.right - 300, window.innerWidth - 308)) + 'px';
                                    contextMenu.style.maxHeight = Math.max(120, window.innerHeight - btnRect.bottom - 20) + 'px';
                                    contextMenu.style.overflowY = 'auto';
                                    const heading = document.createElement('div');
                                    heading.textContent = 'Add to epic';
                                    heading.style.cssText = 'padding:8px 12px;font-size:12px;font-weight:600;color:var(--text-secondary)';
                                    contextMenu.appendChild(heading);
                                    const choices = Array.from(fileEpicFilter?.options || []).filter(option => option.value && option.value !== '__none__');
                                    if (!choices.length) heading.textContent = 'No epics yet. Create an epic first.';
                                    for (const option of choices) {
                                        const choice = document.createElement('button');
                                        choice.type = 'button'; choice.textContent = option.textContent;
                                        choice.style.cssText = addEpic.style.cssText;
                                        const linked = (file.epics || []).some(epic => epic.epicId === option.value);
                                        choice.disabled = linked;
                                        if (linked) { choice.textContent += ' ✓'; choice.style.opacity = '.55'; }
                                        choice.addEventListener('click', async event => {
                                            event.stopPropagation();
                                            const buttons = contextMenu.querySelectorAll('button');
                                            buttons.forEach(button => button.disabled = true);
                                            heading.textContent = 'Adding…';
                                            try {
                                                const response = await fetch('/api/epics/' + encodeURIComponent(option.value) + '/docs', {
                                                    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({fileIds:[file.id]})
                                                });
                                                const result = await response.json();
                                                if (!response.ok || !result.linked) throw new Error(result.error || 'Could not add document.');
                                                contextMenu.remove();
                                                fetchFiles(1);
                                                document.dispatchEvent(new CustomEvent('lfg-document-linked'));
                                            } catch (error) {
                                                heading.textContent = error.message || 'Could not add document.';
                                                buttons.forEach(button => button.disabled = button.textContent.endsWith(' ✓'));
                                            }
                                        });
                                        contextMenu.appendChild(choice);
                                    }
                                    contextMenu.querySelector('button:not(:disabled)')?.focus();
                                });
                                contextMenu.addEventListener('keydown', event => {
                                    if (event.key === 'Escape') { contextMenu.remove(); contextMenuBtn.focus(); }
                                });

                                // Delete option
                                const deleteOption = document.createElement('button');
                                deleteOption.style.cssText = `
                                    display: flex;
                                    align-items: center;
                                    gap: 8px;
                                    width: 100%;
                                    padding: 8px 12px;
                                    background: none;
                                    border: none;
                                    color: #e2e8f0;
                                    cursor: pointer;
                                    text-align: left;
                                    font-size: 14px;
                                    transition: background 0.2s;
                                    border-radius: 4px;
                                `;
                                deleteOption.innerHTML = '<i class="fas fa-trash"></i> Delete';
                                deleteOption.onmouseover = function() { this.style.background = 'rgba(239, 68, 68, 0.1)'; this.style.color = '#ef4444'; };
                                deleteOption.onmouseout = function() { this.style.background = 'transparent'; this.style.color = 'var(--text-color)'; };
                                deleteOption.addEventListener('click', () => {
                                    contextMenu.remove();
                                    if (confirm(`Are you sure you want to delete "${file.name}"? This action cannot be undone.`)) {
                                        deleteFile(file.id);
                                    }
                                });
                                
                                contextMenu.appendChild(deleteOption);
                                document.body.appendChild(contextMenu);
                                
                                // Keep context button visible when hovering over the menu
                                contextMenu.addEventListener('mouseenter', () => {
                                    contextMenuBtn.style.opacity = '0.7';
                                });
                                
                                contextMenu.addEventListener('mouseleave', (e) => {
                                    // Check if we're going back to the file item
                                    if (!fileItem.contains(e.relatedTarget)) {
                                        contextMenuBtn.style.opacity = '0';
                                        contextMenu.remove();
                                    }
                                });
                                
                                // Close menu when clicking outside
                                const closeMenu = (event) => {
                                    if (!contextMenu.contains(event.target) && event.target !== contextMenuBtn) {
                                        contextMenu.remove();
                                        document.removeEventListener('click', closeMenu);
                                    }
                                };
                                setTimeout(() => document.addEventListener('click', closeMenu), 0);
                            });
                            
                            // Make file item container relative for absolute positioning
                            fileItem.style.position = 'relative';
                            
                            // Assemble the structure
                            fileItem.appendChild(fileIcon);
                            fileItem.appendChild(fileName);
                            fileItem.appendChild(fileDate);
                            fileItem.appendChild(contextMenuBtn);
                            
                            // Add to list
                            groupBody.appendChild(fileItem);
                        });
                        
                        // Show pagination if needed
                        if (data.pagination && data.pagination.pages > 1) {
                            fileBrowserPagination.style.display = 'block';
                            fileBrowserPagination.innerHTML = buildPaginationHTML(data.pagination);
                            attachPaginationListeners();
                        } else {
                            fileBrowserPagination.style.display = 'none';
                        }
                        
                        // Attach event listeners to file items
                        attachFileItemListeners();

                        // Decorate rows with unresolved comment counts (best-effort).
                        fetch(`/api/projects/${projectId}/comment-counts`)
                            .then(r => r.ok ? r.json() : { counts: {} })
                            .then(cc => {
                                const counts = (cc && cc.counts) || {};
                                Object.keys(counts).forEach(fid => {
                                    const n = counts[fid];
                                    if (!n) return;
                                    const row = fileBrowserList.querySelector(`[data-file-id="${fid}"] .file-name`);
                                    if (row && !row.querySelector('.file-comment-badge')) {
                                        const badge = document.createElement('span');
                                        badge.className = 'file-comment-badge';
                                        badge.title = n + ' open comment' + (n > 1 ? 's' : '');
                                        badge.style.cssText = 'display:inline-flex;align-items:center;gap:4px;margin-left:8px;color:var(--text-secondary);font-size:11px;vertical-align:middle;';
                                        badge.innerHTML = '<i class="fas fa-comment" style="font-size:0.62rem;"></i>' + n;
                                        row.appendChild(badge);
                                    }
                                });
                            })
                            .catch(() => {});

                        // Auto-open file if specified — route through viewFileContent
                        // so it shows the loading spinner and shares all viewer logic
                        // (title edit, actions, inline comments, error/retry state).
                        if (options.openFileId) {
                            setTimeout(() => {
                                if (typeof window.viewFileContent === 'function') {
                                    window.viewFileContent(options.openFileId, options.openFileName || 'Document');
                                }
                            }, 50); // let the DOM settle first
                        }
                        
                    } else {
                        fileBrowserList.style.display = 'none';
                        fileBrowserEmpty.style.display = 'block';
                        fileBrowserPagination.style.display = 'none';
                        document.getElementById('file-table-header').style.display = 'none';
                    }
                })
                .catch(error => {
                    console.error('[ArtifactsLoader] Error loading file browser:', error);
                    fileBrowserLoading.style.display = 'none';
                    fileBrowserEmpty.style.display = 'block';
                    showToast('Failed to load files', 'error');
                });
            };
            
            // Helper function to get file icon based on type
            const getFileIcon = (type) => {
                const icons = {
                    'prd': 'fas fa-file-alt',
                    'implementation': 'fas fa-code',
                    'design': 'fas fa-palette',
                    'test': 'fas fa-vial',
                    'analysis': 'fas fa-chart-line',
                    'documentation': 'fas fa-book',
                    'readme': 'fas fa-info-circle',
                    'report': 'fas fa-chart-bar',
                    'sow': 'fas fa-file-contract',
                    'architecture': 'fas fa-project-diagram',
                    'test_plan': 'fas fa-tasks',
                    'research': 'fas fa-microscope',
                    'spec': 'fas fa-clipboard-list',
                    // A saved page preview is a rendered page, not prose — give it an
                    // icon that says so in a list of documents.
                    'page_preview': 'fas fa-window-maximize',
                    'tech_analysis': 'fas fa-code',
                    'design_language': 'fas fa-palette',
                    'other': 'fas fa-file'
                };
                // Return specific icon if available, otherwise return generic file icon
                return icons[String(type || '').toLowerCase()] || icons.other;
            };
            
            // Helper function to escape HTML
            const escapeHtml = (text) => {
                const div = document.createElement('div');
                div.textContent = text;
                return div.innerHTML;
            };
            
            // Helper function to format relative time
            const formatRelativeTime = (dateString) => {
                const date = new Date(dateString);
                const now = new Date();
                const diff = now - date;
                const minutes = Math.floor(diff / 60000);
                const hours = Math.floor(minutes / 60);
                const days = Math.floor(hours / 24);
                
                if (days > 0) return `${days}d ago`;
                if (hours > 0) return `${hours}h ago`;
                if (minutes > 0) return `${minutes}m ago`;
                return 'just now';
            };
            
            // Update type filter options
            const updateEpicFilterOptions = (epicList) => {
                if (!fileEpicFilter) return;
                const prev = fileEpicFilter.value;
                let html = '<option value="">All Epics</option>';
                (epicList || []).sort((a,b) => (new Date(b.createdAt || 0) - new Date(a.createdAt || 0)) || (b.epicKey || "").localeCompare(a.epicKey || "", undefined, {numeric:true})).forEach(e => {
                    const label = (e.epicKey ? e.epicKey + ' · ' : '') + e.name;
                    html += `<option value="${e.id}">${label}</option>`;
                });
                html += '<option value="__none__">Unassigned</option>';
                fileEpicFilter.innerHTML = html;
                fileEpicFilter.value = prev || '';
                let targets = document.getElementById('doc-epic-drop-targets');
                if (!targets) {
                    targets = document.createElement('div'); targets.id = 'doc-epic-drop-targets';
                    targets.hidden = true; fileEpicFilter.parentElement.after(targets);
                }
                targets.replaceChildren();
                for (const epic of epicList || []) {
                    const target = document.createElement('button'); target.type = 'button';
                    target.dataset.epicDrop = epic.id;
                    target.textContent = 'Link to ' + (epic.epicKey || epic.name);
                    targets.appendChild(target);
                }

            };

            if (fileEpicFilter) {
                fileEpicFilter.addEventListener('change', function() {
                    currentEpic = this.value;
                    fetchFiles(1);
                });
            }

            const updateTypeFilterOptions = (types) => {
                fileTypeFilter.replaceChildren(new Option('All Types', ''));
                const entries = Array.isArray(types) ? types.map(type => [type, {name:type.replace(/_/g, ' ')}]) : Object.entries(types || {});
                for (const [type, info] of entries) {
                    const labels = { prd:'Requirements', tech_analysis:'Technical analysis', page_preview:'Preview', design_language:'Design language' };
                    const label = labels[type] || String(info.name || type).replace(/_/g, ' ').replace(/^./, char => char.toUpperCase());
                    fileTypeFilter.add(new Option(label + (info.count == null ? '' : ` (${info.count})`), type));
                }
                fileTypeFilter.value = currentType;
            };
            
            // Build pagination HTML
            const buildPaginationHTML = (pagination) => {
                let html = '<div class="pagination-controls">';
                
                // Previous button
                html += `<button class="pagination-btn" data-page="${pagination.page - 1}" ${!pagination.has_previous ? 'disabled' : ''}>
                    <i class="fas fa-chevron-left"></i>
                </button>`;
                
                // Page numbers
                const maxPages = 5;
                let startPage = Math.max(1, pagination.page - Math.floor(maxPages / 2));
                let endPage = Math.min(pagination.pages, startPage + maxPages - 1);
                
                if (endPage - startPage < maxPages - 1) {
                    startPage = Math.max(1, endPage - maxPages + 1);
                }
                
                for (let i = startPage; i <= endPage; i++) {
                    html += `<button class="pagination-btn ${i === pagination.page ? 'active' : ''}" data-page="${i}">${i}</button>`;
                }
                
                // Next button
                html += `<button class="pagination-btn" data-page="${pagination.page + 1}" ${!pagination.has_next ? 'disabled' : ''}>
                    <i class="fas fa-chevron-right"></i>
                </button>`;
                
                html += `<span class="pagination-info">${pagination.total} files</span>`;
                html += '</div>';
                
                return html;
            };
            
            // Attach pagination event listeners
            const attachPaginationListeners = () => {
                document.querySelectorAll('.pagination-btn').forEach(btn => {
                    btn.addEventListener('click', function() {
                        if (!this.disabled) {
                            currentPage = parseInt(this.dataset.page);
                            fetchFiles(currentPage);
                        }
                    });
                });
            };
            
            // Attach file item event listeners
            const attachFileItemListeners = () => {
                // Click on file item to view
                document.querySelectorAll('.file-list-item').forEach(item => {
                    item.addEventListener('click', function(e) {
                        const fileId = this.dataset.fileId;
                        const fileName = this.dataset.fileName;
                        viewFileContent(fileId, fileName);
                    });
                    
                    // Add right-click context menu
                    item.addEventListener('contextmenu', function(e) {
                        e.preventDefault();
                        const fileId = this.dataset.fileId;
                        const fileName = this.dataset.fileName;
                        showContextMenu(e.pageX, e.pageY, fileId, fileName);
                    });
                });
            };
            
            // Context menu functionality
            let contextMenu = null;
            
            const showContextMenu = (x, y, fileId, fileName) => {
                // Remove existing menu
                if (contextMenu) {
                    contextMenu.remove();
                }
                
                // Create context menu
                contextMenu = document.createElement('div');
                contextMenu.className = 'file-context-menu';
                contextMenu.style.left = x + 'px';
                contextMenu.style.top = y + 'px';
                contextMenu.style.display = 'block';
                
                contextMenu.innerHTML = `
                    <div class="context-menu-item" data-action="view">
                        <i class="fas fa-eye"></i> View
                    </div>
                    <div class="context-menu-item" data-action="copy">
                        <i class="fas fa-copy"></i> Copy Content
                    </div>
                    <div class="context-menu-item" data-action="archive">
                        <i class="fas fa-archive"></i> Archive
                    </div>
                    <div class="context-menu-item delete" data-action="delete">
                        <i class="fas fa-trash"></i> Delete
                    </div>
                `;
                
                document.body.appendChild(contextMenu);
                
                // Handle menu item clicks
                contextMenu.querySelectorAll('.context-menu-item').forEach(item => {
                    item.addEventListener('click', function() {
                        const action = this.dataset.action;
                        contextMenu.remove();
                        
                        switch(action) {
                            case 'view':
                                viewFileContent(fileId, fileName);
                                break;
                            case 'copy':
                                copyFileContent(fileId);
                                break;
                            case 'archive':
                                if (confirm(`Are you sure you want to archive "${fileName}"?`)) {
                                    archiveFile(fileId);
                                }
                                break;
                            case 'delete':
                                if (confirm(`Are you sure you want to delete "${fileName}"? This action cannot be undone.`)) {
                                    deleteFile(fileId);
                                }
                                break;
                        }
                    });
                });
                
                // Close menu when clicking outside
                const closeMenu = (e) => {
                    if (contextMenu && !contextMenu.contains(e.target)) {
                        contextMenu.remove();
                        contextMenu = null;
                        document.removeEventListener('click', closeMenu);
                    }
                };
                
                setTimeout(() => {
                    document.addEventListener('click', closeMenu);
                }, 0);
            };
            
            // View file content in the viewer panel
            const viewFileContent = (fileId, fileName) => {
                const projectId = getCurrentProjectId();
                if (!projectId) {
                    console.error('[ArtifactsLoader] No project ID available for viewing file');
                    showToast('Error: No project ID available', 'error');
                    return;
                }
                
                
                // Ensure artifacts panel is open and documents tab is active
                const artifactsPanel = document.getElementById('artifacts-panel');
                const isArtifactsPanelOpen = artifactsPanel && artifactsPanel.classList.contains('expanded');
                
                if (!isArtifactsPanelOpen) {
                    if (window.ArtifactsPanel && typeof window.ArtifactsPanel.toggle === 'function') {
                        window.ArtifactsPanel.toggle(true); // Force open
                    }
                }
                
                // Switch to filebrowser tab instead of documents
                const filebrowserTab = document.querySelector('[data-tab="filebrowser"]');
                if (filebrowserTab && !filebrowserTab.classList.contains('active')) {
                    
                    // Try multiple methods to switch tab
                    if (window.switchTab) {
                        window.switchTab('filebrowser');
                    } else {
                        // Fallback: manually trigger tab switch
                        
                        // Remove active class from all tabs and panes
                        document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
                        document.querySelectorAll('.tab-pane').forEach(pane => pane.classList.remove('active'));
                        
                        // Activate filebrowser tab
                        filebrowserTab.classList.add('active');
                        const filebrowserPane = document.getElementById('filebrowser');
                        if (filebrowserPane) {
                            filebrowserPane.classList.add('active');
                        }
                    }
                }
                
                // Close any open version drawer when viewing a different file
                const existingDrawer = document.querySelector('.version-drawer');
                if (existingDrawer && existingDrawer.dataset.fileId !== String(fileId)) {
                    window.closeVersionDrawer();
                }

                // Show the viewer immediately with a loading state so the click feels
                // responsive even when the content fetch is slow.
                fileBrowserMain.style.display = 'none';
                fileBrowserViewer.style.display = 'flex';
                if (viewerTitle) {
                    viewerTitle.innerHTML = `<span id="viewer-title-text">${escapeHtml(fileName || 'Loading…')}</span>`;
                }
                const loadingMarkdown = document.getElementById('viewer-markdown');
                if (loadingMarkdown) {
                    loadingMarkdown.innerHTML = `
                        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0.75rem;padding:4rem 1rem;color:var(--text-secondary);">
                            <div class="spinner" style="width:28px;height:28px;border:3px solid var(--border-color);border-top-color:var(--primary-color);border-radius:50%;animation:af-spin 0.7s linear infinite;"></div>
                            <div style="font-size:0.85rem;">Loading document…</div>
                        </div>`;
                    if (!document.getElementById('af-spin-style')) {
                        const s = document.createElement('style');
                        s.id = 'af-spin-style';
                        s.textContent = '@keyframes af-spin{to{transform:rotate(360deg)}}';
                        document.head.appendChild(s);
                    }
                }

                fetch(`/projects/${projectId}/api/files/${fileId}/content`, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': getCsrfToken(),
                    }
                })
                .then(response => response.json())
                .then(data => {
                    // Viewer already visible from the loading state above.
                    fileBrowserMain.style.display = 'none';
                    fileBrowserViewer.style.display = 'flex';
                    
                    // Set title with inline edit capability
                    viewerTitle.innerHTML = `
                        <span id="viewer-title-text" title="${data.name || fileName}">${data.name || fileName}</span>
                        <button id="viewer-title-edit" title="Edit name">
                            <i class="fas fa-pencil" style="font-size: 12px;"></i>
                        </button>
                    `;
                    
                    // Add inline edit functionality
                    const titleEditBtn = document.getElementById('viewer-title-edit');
                    const titleText = document.getElementById('viewer-title-text');
                    
                    if (titleEditBtn && titleText) {
                        titleEditBtn.addEventListener('click', function(e) {
                            e.stopPropagation();
                            
                            // Get current name
                            const currentName = titleText.textContent;
                            
                            // Create input field
                            const input = document.createElement('input');
                            input.type = 'text';
                            input.value = currentName;
                            input.style.cssText = `
                                background: #1a1a1a;
                                border: 1px solid #333;
                                border-radius: 4px;
                                color: #e2e8f0;
                                padding: 4px 8px;
                                font-size: 16px;
                                font-weight: 600;
                                width: 300px;
                            `;
                            
                            // Replace text with input
                            titleText.style.display = 'none';
                            titleEditBtn.style.display = 'none';
                            viewerTitle.insertBefore(input, titleText);
                            input.focus();
                            input.select();
                            
                            // Handle save
                            const saveTitle = async () => {
                                const newName = input.value.trim();
                                if (newName && newName !== currentName) {
                                    try {
                                        const response = await fetch(`/projects/${projectId}/api/files/${fileId}/rename/`, {
                                            method: 'POST',
                                            headers: {
                                                'Content-Type': 'application/json',
                                                'X-CSRFToken': getCsrfToken(),
                                            },
                                            body: JSON.stringify({ name: newName })
                                        });
                                        
                                        const result = await response.json();
                                        if (result.success) {
                                            titleText.textContent = newName;
                                            window.currentFileData.fileName = newName;
                                            showToast('File renamed successfully', 'success');
                                            // Refresh file list
                                            fetchFiles(currentPage);
                                        } else {
                                            showToast('Failed to rename file: ' + (result.error || 'Unknown error'), 'error');
                                        }
                                    } catch (error) {
                                        console.error('Error renaming file:', error);
                                        showToast('Failed to rename file', 'error');
                                    }
                                }
                                
                                // Restore original view
                                input.remove();
                                titleText.style.display = '';
                                titleEditBtn.style.display = '';
                            };
                            
                            // Handle cancel
                            const cancelEdit = () => {
                                input.remove();
                                titleText.style.display = '';
                                titleEditBtn.style.display = '';
                            };
                            
                            // Event listeners
                            input.addEventListener('blur', saveTitle);
                            input.addEventListener('keydown', function(e) {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    saveTitle();
                                } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    cancelEdit();
                                }
                            });
                        });
                    }
                    
                    // Reset editor state
                    if (window.currentWysiwygEditor) {
                        window.currentWysiwygEditor = null;
                    }
                    window.currentFileData = {
                        fileId: fileId,
                        fileName: data.name || fileName,
                        content: data.content || '',
                        type: data.type
                    };
                    
                    // Render markdown content
                    const content = data.content || 'No content available';

                    
                    // Create compact action buttons
                    const viewerActions = document.getElementById('viewer-actions');


                    if (viewerActions) {
                        // Clear existing buttons
                        viewerActions.innerHTML = '';

                        
                        // Common button style
                        const buttonStyle = `
                            background: transparent;
                            border: none;
                            color: var(--text-secondary);
                            cursor: pointer;
                            padding: 6px;
                            font-size: 14px;
                            transition: all 0.2s;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                        `;
                        

                        // Edit button with full text
                        const editButton = document.createElement('button');
                        editButton.id = 'viewer-edit';
                        editButton.style.cssText = buttonStyle + 'padding: 6px; gap: 6px;';
                        editButton.innerHTML = '<i class="fas fa-edit"></i>';
                        editButton.title = 'Edit full text';
                        editButton.onmouseover = function() { this.style.color = 'var(--text-color)'; };
                        editButton.onmouseout = function() { this.style.color = 'var(--text-secondary)'; };
                        editButton.addEventListener('click', () => enableEditMode());
                        
                        // Copy button
                        const copyButton = document.createElement('button');
                        copyButton.id = 'viewer-copy';
                        copyButton.style.cssText = buttonStyle;
                        copyButton.innerHTML = '<i class="fas fa-copy"></i>';
                        copyButton.title = 'Copy';
                        copyButton.onmouseover = function() { this.style.color = 'var(--text-color)'; };
                        copyButton.onmouseout = function() { this.style.color = 'var(--text-secondary)'; };
                        copyButton.addEventListener('click', () => {
                            if (window.currentFileData && window.currentFileData.content) {
                                ArtifactsLoader.copyToClipboard(window.currentFileData.content, 'Markdown content');
                            }
                        });
                        
                        // Options dropdown button
                        const optionsButton = document.createElement('button');
                        optionsButton.id = 'viewer-options';
                        optionsButton.style.cssText = buttonStyle + 'position: relative;';
                        optionsButton.innerHTML = '<i class="fas fa-ellipsis-v"></i>';
                        optionsButton.title = 'More options';
                        optionsButton.onmouseover = function() { this.style.color = 'var(--text-color)'; };
                        optionsButton.onmouseout = function() { this.style.color = 'var(--text-secondary)'; };
                        
                        // Create dropdown menu
                        const dropdownMenu = document.createElement('div');
                        dropdownMenu.id = 'viewer-options-dropdown';
                        dropdownMenu.style.cssText = `
                            position: absolute;
                            top: 100%;
                            right: 0;
                            background: #1a1a1a;
                            border: 1px solid #333;
                            border-radius: 6px;
                            min-width: 160px;
                            box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                            display: none;
                            z-index: 1000;
                            margin-top: 4px;
                        `;
                        
                        // Download option with submenu
                        const downloadOption = document.createElement('div');
                        downloadOption.style.cssText = `
                            position: relative;
                        `;
                        
                        const downloadButton = document.createElement('button');
                        downloadButton.style.cssText = `
                            display: flex;
                            align-items: center;
                            gap: 8px;
                            width: 100%;
                            padding: 8px 12px;
                            background: transparent;
                            border: none;
                            color: #e2e8f0;
                            cursor: pointer;
                            text-align: left;
                            font-size: 14px;
                            transition: background 0.2s;
                        `;
                        downloadButton.innerHTML = '<span><i class="fas fa-download"></i> Download</span>';
                        downloadButton.onmouseover = function() { this.style.background = '#2a2a2a'; };
                        downloadButton.onmouseout = function() { this.style.background = 'transparent'; };
                        
                        // Create download format submenu
                        const downloadSubmenu = document.createElement('div');
                        downloadSubmenu.style.cssText = `
                            position: absolute;
                            right: 100%;
                            top: 0;
                            background: #1a1a1a;
                            border: 1px solid #333;
                            border-radius: 6px;
                            min-width: 120px;
                            box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                            display: none;
                            margin-right: 4px;
                        `;
                        
                        // PDF option
                        const pdfOption = document.createElement('button');
                        pdfOption.style.cssText = `
                            display: flex;
                            align-items: center;
                            gap: 8px;
                            width: 100%;
                            padding: 8px 12px;
                            background: transparent;
                            border: none;
                            color: #e2e8f0;
                            cursor: pointer;
                            text-align: left;
                            font-size: 14px;
                            transition: background 0.2s;
                        `;
                        pdfOption.innerHTML = '<i class="fas fa-file-pdf"></i> PDF';
                        pdfOption.onmouseover = function() { this.style.background = '#2a2a2a'; };
                        pdfOption.onmouseout = function() { this.style.background = 'transparent'; };
                        pdfOption.addEventListener('click', () => {
                            dropdownMenu.style.display = 'none';
                            if (window.currentFileData) {
                                const title = window.currentFileData.fileName || 'Document';
                                const content = window.currentFileData.content || '';
                                ArtifactsLoader.downloadFileAsPDF(projectId, title, content);
                            }
                        });
                        
                        // DOC option
                        const docOption = document.createElement('button');
                        docOption.style.cssText = `
                            display: flex;
                            align-items: center;
                            gap: 8px;
                            width: 100%;
                            padding: 8px 12px;
                            background: transparent;
                            border: none;
                            color: #e2e8f0;
                            cursor: pointer;
                            text-align: left;
                            font-size: 14px;
                            transition: background 0.2s;
                        `;
                        docOption.innerHTML = '<i class="fas fa-file-word"></i> DOC';
                        docOption.onmouseover = function() { this.style.background = '#2a2a2a'; };
                        docOption.onmouseout = function() { this.style.background = 'transparent'; };
                        docOption.addEventListener('click', () => {
                            dropdownMenu.style.display = 'none';
                            if (window.currentFileData) {
                                const fileName = window.currentFileData.fileName || 'document';
                                const content = window.currentFileData.content || '';
                                ArtifactsLoader.downloadAsDoc(fileName, content);
                            }
                        });
                        
                        // Markdown option
                        const mdOption = document.createElement('button');
                        mdOption.style.cssText = `
                            display: flex;
                            align-items: center;
                            gap: 8px;
                            width: 100%;
                            padding: 8px 12px;
                            background: transparent;
                            border: none;
                            color: #e2e8f0;
                            cursor: pointer;
                            text-align: left;
                            font-size: 14px;
                            transition: background 0.2s;
                        `;
                        mdOption.innerHTML = '<i class="fas fa-file-code"></i> Markdown';
                        mdOption.onmouseover = function() { this.style.background = '#2a2a2a'; };
                        mdOption.onmouseout = function() { this.style.background = 'transparent'; };
                        mdOption.addEventListener('click', () => {
                            dropdownMenu.style.display = 'none';
                            if (window.currentFileData) {
                                const fileName = window.currentFileData.fileName || 'document';
                                const content = window.currentFileData.content || '';
                                ArtifactsLoader.downloadAsMarkdown(fileName, content);
                            }
                        });
                        
                        downloadSubmenu.appendChild(pdfOption);
                        downloadSubmenu.appendChild(docOption);
                        downloadSubmenu.appendChild(mdOption);
                        
                        downloadOption.appendChild(downloadButton);
                        downloadOption.appendChild(downloadSubmenu);
                        
                        // Show submenu on hover — keep it open while moving between the
                        // Download row and the flyout (small hide delay bridges the gap).
                        let submenuHideTimer = null;
                        const showSubmenu = () => { if (submenuHideTimer) { clearTimeout(submenuHideTimer); submenuHideTimer = null; } downloadSubmenu.style.display = 'block'; };
                        const hideSubmenuSoon = () => { submenuHideTimer = setTimeout(() => { downloadSubmenu.style.display = 'none'; }, 260); };
                        downloadOption.addEventListener('mouseenter', showSubmenu);
                        downloadOption.addEventListener('mouseleave', hideSubmenuSoon);
                        downloadSubmenu.addEventListener('mouseenter', showSubmenu);
                        downloadSubmenu.addEventListener('mouseleave', hideSubmenuSoon);
                        
                        // Delete option
                        const deleteOption = document.createElement('button');
                        deleteOption.style.cssText = `
                            display: flex;
                            align-items: center;
                            gap: 8px;
                            width: 100%;
                            padding: 8px 12px;
                            background: transparent;
                            border: none;
                            color: #ef4444;
                            cursor: pointer;
                            text-align: left;
                            font-size: 14px;
                            transition: background 0.2s;
                        `;
                        deleteOption.innerHTML = '<i class="fas fa-trash"></i> Delete';
                        deleteOption.onmouseover = function() { this.style.background = 'rgba(239, 68, 68, 0.1)'; };
                        deleteOption.onmouseout = function() { this.style.background = 'transparent'; };
                        deleteOption.addEventListener('click', () => {
                            dropdownMenu.style.display = 'none';
                            const fileName = data.name || window.currentFileData.fileName;
                            if (confirm(`Are you sure you want to delete "${fileName}"? This action cannot be undone.`)) {
                                deleteFile(fileId);
                            }
                        });
                        
                        // Version history option
                        const versionOption = document.createElement('button');
                        versionOption.style.cssText = `
                            display: flex;
                            align-items: center;
                            gap: 8px;
                            width: 100%;
                            padding: 8px 12px;
                            background: transparent;
                            border: none;
                            color: #e2e8f0;
                            cursor: pointer;
                            text-align: left;
                            font-size: 14px;
                            transition: background 0.2s;
                        `;
                        versionOption.innerHTML = '<i class="fas fa-history"></i> Version History';
                        versionOption.onmouseover = function() { this.style.background = '#2a2a2a'; };
                        versionOption.onmouseout = function() { this.style.background = 'transparent'; };
                        versionOption.addEventListener('click', () => {
                            dropdownMenu.style.display = 'none';
                            const currentFileId = window.currentFileData ? window.currentFileData.fileId : fileId;
                            showVersionHistory(currentFileId);
                        });
                        
                        dropdownMenu.appendChild(versionOption);
                        dropdownMenu.appendChild(downloadOption);
                        dropdownMenu.appendChild(deleteOption);
                        
                        // Toggle dropdown
                        optionsButton.addEventListener('click', (e) => {
                            e.stopPropagation();
                            const isOpen = dropdownMenu.style.display === 'block';
                            dropdownMenu.style.display = isOpen ? 'none' : 'block';
                        });
                        
                        // Close dropdown when clicking outside
                        document.addEventListener('click', () => {
                            dropdownMenu.style.display = 'none';
                        });
                        
                        // Create wrapper for options button with dropdown
                        const optionsWrapper = document.createElement('div');
                        optionsWrapper.style.cssText = 'position: relative; display: flex;';
                        optionsWrapper.appendChild(optionsButton);
                        optionsWrapper.appendChild(dropdownMenu);
                        
                        // Read mode — every document type renders through this
                        // toolbar, so the button belongs here rather than on any
                        // one viewer.
                        const readButton = document.createElement('button');
                        readButton.id = 'viewer-read';
                        readButton.style.cssText = buttonStyle;
                        readButton.innerHTML = '<i class="fas fa-book-open"></i>';
                        readButton.title = 'Read mode';
                        readButton.onmouseover = function() { this.style.color = 'var(--text-color)'; };
                        readButton.onmouseout = function() { this.style.color = 'var(--text-secondary)'; };
                        readButton.addEventListener('click', () => ArtifactsLoader.openReadMode());

                        // Append buttons to actions container
                        viewerActions.appendChild(readButton);
                        viewerActions.appendChild(editButton);
                        viewerActions.appendChild(copyButton);
                        viewerActions.appendChild(optionsWrapper);
                        
                        // Ensure viewer actions are always visible
                        viewerActions.style.display = 'flex';
                    }
                    
                    // Configure marked if not already configured
                    if (typeof marked !== 'undefined' && !window.markedConfigured) {
                        marked.setOptions({
                            gfm: true,          // Enable GitHub Flavored Markdown
                            breaks: true,       // Add <br> on line breaks
                            headerIds: true,    // Add IDs to headers
                            mangle: false,      // Don't mangle header IDs
                            tables: true,       // Enable table support
                            smartLists: true,   // Improve behavior of lists
                            xhtml: false        // Don't use XHTML compatible tags
                        });
                        window.markedConfigured = true;
                    }
                    
                    // Check if content appears to be markdown by looking for common markdown patterns
                    const isMarkdownContent = (content) => {
                        if (!content) return false;
                        // Check for headers, lists, code blocks, tables, links, or emphasis
                        return /^#{1,6}\s|^\*\s|^\-\s|^\d+\.\s|```|^\|.*\|$|\[.*\]\(.*\)|\*\*.*\*\*|\*.*\*/m.test(content);
                    };
                    
                    // A saved page preview is a WHOLE HTML DOCUMENT. Render it, rather than
                    // dumping several hundred lines of markup as text — this is the Docs
                    // view of the same thing the chat card shows.
                    if (data.type === 'page_preview') {
                        // Preview by default, code on demand — the markup IS the document,
                        // so it has to stay reachable, but nobody opens a saved page to
                        // read 600 lines of CSS first.
                        const wrap = document.createElement('div');
                        wrap.className = 'pv-doc';
                        wrap.innerHTML =
                            '<div class="pv-doc-bar">' +
                                '<button type="button" class="pv-doc-tab is-on" data-pvdoc="render">Preview</button>' +
                                '<button type="button" class="pv-doc-tab" data-pvdoc="code">Code</button>' +
                                '<button type="button" class="pv-doc-open" data-pvdoc="open" title="Open in a new tab">' +
                                    '<i class="fas fa-arrow-up-right-from-square"></i></button>' +
                            '</div>' +
                            '<div class="pv-doc-body"></div>';
                        const body = wrap.querySelector('.pv-doc-body');

                        const showRender = () => {
                            const frame = document.createElement('iframe');
                            window.DesignPreview.configure(frame, content);
                            frame.className = 'pv-doc-frame';
                            body.innerHTML = '';
                            body.appendChild(frame);
                        };
                        const showCode = () => {
                            const pre = document.createElement('pre');
                            pre.className = 'pv-doc-code';
                            pre.textContent = content;   // escaped by textContent
                            body.innerHTML = '';
                            body.appendChild(pre);
                        };
                        showRender();

                        wrap.addEventListener('click', (e) => {
                            const btn = e.target.closest('[data-pvdoc]');
                            if (!btn) return;
                            const mode = btn.getAttribute('data-pvdoc');
                            if (mode === 'open') {
                                window.DesignPreview.open(content);
                                return;
                            }
                            wrap.querySelectorAll('.pv-doc-tab').forEach((t) => t.classList.remove('is-on'));
                            btn.classList.add('is-on');
                            if (mode === 'code') showCode(); else showRender();
                        });

                        viewerMarkdown.innerHTML = '';
                        viewerMarkdown.appendChild(wrap);
                        return;
                    }

                    // Always render as markdown if it contains markdown patterns or is a known markdown type
                    const knownMarkdownTypes = ['prd', 'implementation', 'design', 'analysis', 'documentation', 'readme'];
                    if (knownMarkdownTypes.includes(data.type) || isMarkdownContent(content)) {
                        // Strip <lfg-file> wrapper tags before rendering
                        const cleanedContent = content.replace(/<lfg-file[^>]*>\n?/g, '').replace(/<\/lfg-file>\s*$/g, '');
                        // Use marked.js if available, otherwise basic rendering
                        if (typeof marked !== 'undefined') {
                            viewerMarkdown.innerHTML = marked.parse(cleanedContent);
                        } else {
                            // Simple markdown rendering
                            let renderedContent = escapeHtml(content);
                            
                            // Convert markdown to HTML (basic conversion)
                            // Headers
                            renderedContent = renderedContent.replace(/^#### (.*$)/gim, '<h4>$1</h4>');
                            renderedContent = renderedContent.replace(/^### (.*$)/gim, '<h3>$1</h3>');
                            renderedContent = renderedContent.replace(/^## (.*$)/gim, '<h2>$1</h2>');
                            renderedContent = renderedContent.replace(/^# (.*$)/gim, '<h1>$1</h1>');
                            
                            // Bold and italic
                            renderedContent = renderedContent.replace(/\*\*\*(.*?)\*\*\*/g, '<strong><em>$1</em></strong>');
                            renderedContent = renderedContent.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
                            renderedContent = renderedContent.replace(/\*(.*?)\*/g, '<em>$1</em>');
                            
                            // Links
                            renderedContent = renderedContent.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank">$1</a>');
                            
                            // Lists
                            renderedContent = renderedContent.replace(/^\* (.+)$/gim, '<li>$1</li>');
                            renderedContent = renderedContent.replace(/^\d+\. (.+)$/gim, '<li>$1</li>');
                            
                            // Wrap consecutive list items
                            renderedContent = renderedContent.replace(/(<li>.*?<\/li>\s*)+/gs, function(match) {
                                return '<ul>' + match + '</ul>';
                            });
                            
                            // Code blocks
                            renderedContent = renderedContent.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');
                            renderedContent = renderedContent.replace(/`([^`]+)`/g, '<code>$1</code>');
                            
                            // Paragraphs
                            renderedContent = renderedContent.split('\n\n').map(para => {
                                if (para.trim() && !para.startsWith('<') && !para.match(/^[\*\d]/)) {
                                    return '<p>' + para + '</p>';
                                }
                                return para;
                            }).join('\n');
                            
                            viewerMarkdown.innerHTML = renderedContent;
                        }
                    } else {
                        // For other file types, display as preformatted text
                        viewerMarkdown.innerHTML = '<pre style="white-space: pre-wrap; word-wrap: break-word;">' + escapeHtml(content) + '</pre>';
                    }
                    
                    // File info is now stored in window.currentFileData and used by action buttons

                    // Wire document comments (select text → comment, reply, resolve).
                    if (window.initDocumentComments) {
                        try {
                            window.initDocumentComments(fileId, getCurrentProjectId(), { canComment: true });
                        } catch (e) { /* comments are optional */ }
                    }
                })
                .catch(error => {
                    console.error('[ArtifactsLoader] Error loading file content:', error);
                    showToast('Failed to load file content', 'error');
                    const errMarkdown = document.getElementById('viewer-markdown');
                    if (errMarkdown) {
                        errMarkdown.innerHTML = `
                            <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0.75rem;padding:4rem 1rem;color:var(--text-secondary);">
                                <i class="fas fa-triangle-exclamation" style="font-size:1.5rem;opacity:0.6;"></i>
                                <div style="font-size:0.85rem;">Couldn't load this document. Please try again.</div>
                                <button class="btn btn-secondary" style="font-size:0.8rem;" onclick="window.viewFileContent('${fileId}', ${JSON.stringify(fileName || '')})">Retry</button>
                            </div>`;
                    }
                });
            };
            window.viewFileContent = viewFileContent;
            
            // Auto-save functionality
            let autoSaveTimer = null;
            let hasUnsavedChanges = false;
            
            // Function to perform auto-save
            const performAutoSave = async () => {
                if (hasUnsavedChanges && window.currentWysiwygEditor) {
                    await saveFileContent(true); // true indicates auto-save
                    hasUnsavedChanges = false;
                }
            };
            
            // Start auto-save timer
            const startAutoSave = () => {
                // Clear existing timer
                if (autoSaveTimer) {
                    clearInterval(autoSaveTimer);
                }
                
                // Set up auto-save every 15 seconds
                autoSaveTimer = setInterval(performAutoSave, 15000);
            };
            
            // Stop auto-save timer
            const stopAutoSave = () => {
                if (autoSaveTimer) {
                    clearInterval(autoSaveTimer);
                    autoSaveTimer = null;
                }
            };
            
            // Create auto-save indicator
            const createAutoSaveIndicator = () => {
                const indicator = document.createElement('span');
                indicator.id = 'auto-save-indicator';
                indicator.style.cssText = `
                    display: none;
                    margin-left: 15px;
                    font-size: 14px;
                    color: #10b981;
                    font-weight: normal;
                `;
                
                // Add to viewer header
                const viewerTitle = document.getElementById('viewer-title');
                if (viewerTitle && viewerTitle.parentElement) {
                    viewerTitle.parentElement.appendChild(indicator);
                }
                
                return indicator;
            };
            
            // Enable edit mode with WYSIWYG editor
            const enableEditMode = () => {
                if (!window.currentFileData) return;
                
                const viewerMarkdown = document.getElementById('viewer-markdown');
                const viewerContent = document.querySelector('.viewer-content');
                const fileBrowserViewer = document.getElementById('filebrowser-viewer');
                
                if (!viewerMarkdown || !fileBrowserViewer) return;
                
                // Create container for WYSIWYG editor
                const editorContainer = document.createElement('div');
                editorContainer.id = 'wysiwyg-editor';
                editorContainer.style.cssText = 'flex: 1; height: calc(100% - 60px); position: relative;';
                
                // Hide the viewer-content to avoid nested scrolling
                if (viewerContent) {
                    viewerContent.style.display = 'none';
                }
                
                // Insert editor directly in the viewer, after header
                const viewerHeader = fileBrowserViewer.querySelector('.viewer-header');
                if (viewerHeader && viewerHeader.nextSibling) {
                    fileBrowserViewer.insertBefore(editorContainer, viewerHeader.nextSibling);
                } else {
                    fileBrowserViewer.appendChild(editorContainer);
                }
                
                // Load Jodit editor if not already loaded
                if (!window.Jodit) {
                    // Load Jodit CSS
                    const joditCss = document.createElement('link');
                    joditCss.rel = 'stylesheet';
                    joditCss.href = 'https://unpkg.com/jodit@3.24.9/build/jodit.min.css';
                    document.head.appendChild(joditCss);
                    
                    // Load Jodit JS
                    const joditScript = document.createElement('script');
                    joditScript.src = 'https://unpkg.com/jodit@3.24.9/build/jodit.min.js';
                    joditScript.onload = () => {
                        setTimeout(() => initializeWysiwygEditor(), 100);
                    };
                    document.head.appendChild(joditScript);
                } else {
                    // Initialize editor immediately
                    initializeWysiwygEditor();
                }
                
                // Hide all viewer buttons
                const editButton = document.getElementById('viewer-edit');
                const copyButton = document.getElementById('viewer-copy');
                const versionButton = document.getElementById('viewer-versions');
                const optionsButton = document.getElementById('viewer-options');
                
                if (editButton) editButton.style.display = 'none';
                if (copyButton) copyButton.style.display = 'none';
                if (versionButton) versionButton.style.display = 'none';
                if (optionsButton) optionsButton.style.display = 'none';
                
                // Add save and cancel buttons
                let saveButton = document.getElementById('viewer-save');
                let cancelButton = document.getElementById('viewer-cancel');
                
                if (!saveButton) {
                    saveButton = document.createElement('button');
                    saveButton.id = 'viewer-save';
                    saveButton.className = 'btn btn-sm';
                    saveButton.style = 'padding: 8px 16px; background: #10b981; color: white; border: none; border-radius: 6px; cursor: pointer; display: flex; align-items: center; gap: 6px;';
                    saveButton.innerHTML = '<i class="fas fa-save"></i> Save';
                    saveButton.title = 'Save changes';
                    saveButton.addEventListener('click', () => saveFileContent());
                    const viewerActions = document.getElementById('viewer-actions');
                    if (viewerActions) viewerActions.appendChild(saveButton);
                }
                
                if (!cancelButton) {
                    cancelButton = document.createElement('button');
                    cancelButton.id = 'viewer-cancel';
                    cancelButton.className = 'btn btn-sm';
                    cancelButton.style = 'padding: 8px 16px; background: #6b7280; color: white; border: none; border-radius: 6px; cursor: pointer; margin-left: 10px; display: flex; align-items: center; gap: 6px;';
                    cancelButton.innerHTML = '<i class="fas fa-times"></i> Cancel';
                    cancelButton.title = 'Cancel editing';
                    cancelButton.addEventListener('click', () => cancelEditMode());
                    const viewerActionsForCancel = document.getElementById('viewer-actions');
                    if (viewerActionsForCancel) viewerActionsForCancel.appendChild(cancelButton);
                }
                
                saveButton.style.display = 'inline-block';
                cancelButton.style.display = 'inline-block';
            };
            
            // Initialize the WYSIWYG editor
            const initializeWysiwygEditor = () => {
                const editorContainer = document.getElementById('wysiwyg-editor');
                if (!editorContainer) return;
                
                // Clear the container
                editorContainer.innerHTML = '';
                
                // Create textarea for Jodit
                const textarea = document.createElement('textarea');
                textarea.id = 'jodit-editor';
                editorContainer.appendChild(textarea);
                
                // Convert markdown to HTML
                let initialHTML = window.currentFileData.content;
                if (window.marked) {
                    marked.setOptions({
                        gfm: true,
                        breaks: true,
                        tables: true
                    });
                    initialHTML = marked.parse(window.currentFileData.content);
                }
                
                // Calculate height to fill the entire viewer area
                const viewerContainer = document.getElementById('filebrowser-viewer');
                const viewerHeader = viewerContainer ? viewerContainer.querySelector('.viewer-header') : null;
                const headerHeight = viewerHeader ? viewerHeader.offsetHeight : 60;
                // Subtract header height and some padding
                const viewerHeight = viewerContainer ? viewerContainer.offsetHeight - headerHeight - 20 : 600;
                
                // Initialize Jodit with dark theme
                try {
                    window.currentWysiwygEditor = Jodit.make('#jodit-editor', {
                    theme: 'dark',
                    height: '100%',
                    minHeight: 400,
                    toolbarSticky: true,
                    toolbarStickyOffset: 0,
                    showCharsCounter: false,
                    showWordsCounter: false,
                    showXPathInStatusbar: false,
                    // Add keyboard shortcuts
                    hotkeys: {
                        'ctrl+s,cmd+s': function(editor) {
                            saveFileContent();
                            return false; // Prevent default browser save
                        }
                    },
                    buttons: [
                        'bold', 'italic', 'underline', 'strikethrough', '|',
                        'ul', 'ol', '|',
                        'font', 'fontsize', 'paragraph', '|',
                        'table', 'link', 'image', '|',
                        'align', '|',
                        'undo', 'redo', '|',
                        'eraser', 'fullsize'
                    ],
                    buttonsMD: [
                        'bold', 'italic', 'underline', '|',
                        'ul', 'ol', '|',
                        'table', 'link', '|',
                        'dots'
                    ],
                    buttonsXS: [
                        'bold', 'italic', '|',
                        'ul', 'ol', '|',
                        'dots'
                    ],
                    style: {
                        background: '#1a1a1a',
                        color: '#e2e8f0'
                    },
                    editorCssClass: 'dark-editor',
                    toolbarAdaptive: false,
                    enter: 'p',
                    defaultMode: Jodit.MODE_WYSIWYG,
                    useSplitMode: false,
                    colors: {
                        greyscale: ['#000000', '#434343', '#666666', '#999999', '#B7B7B7', '#CCCCCC', '#D9D9D9', '#EFEFEF', '#F3F3F3', '#FFFFFF'],
                        palette: ['#8B5CF6', '#60A5FA', '#10B981', '#F59E0B', '#EF4444', '#EC4899', '#8B5CF6', '#3B82F6', '#06B6D4', '#84CC16']
                    },
                    controls: {
                        font: {
                            list: {
                                "'Open Sans', sans-serif": 'Open Sans',
                                'Helvetica, sans-serif': 'Helvetica',
                                'Arial, sans-serif': 'Arial',
                                'Georgia, serif': 'Georgia',
                                'Impact, sans-serif': 'Impact',
                                'Tahoma, sans-serif': 'Tahoma',
                                'Verdana, sans-serif': 'Verdana'
                            }
                        }
                    },
                    events: {
                        afterInit: function(editor) {
                            // Ensure text color persists
                            editor.editor.style.color = '#e2e8f0';
                            editor.editor.style.backgroundColor = '#1a1a1a';
                            
                            // Also set default paragraph style
                            const style = editor.createInside.element('style');
                            style.innerHTML = `
                                * { color: #e2e8f0 !important; }
                                p { color: #e2e8f0 !important; }
                                div { color: #e2e8f0 !important; }
                                span { color: #e2e8f0 !important; }
                            `;
                            editor.editor.appendChild(style);
                        },
                        change: function() {
                            // Mark as having unsaved changes
                            hasUnsavedChanges = true;
                            // Keep text color on change
                            const editor = this.editor;
                            if (editor) {
                                const walker = document.createTreeWalker(
                                    editor,
                                    NodeFilter.SHOW_ELEMENT,
                                    null,
                                    false
                                );
                                
                                let node;
                                while (node = walker.nextNode()) {
                                    if (!node.style.color || node.style.color === '') {
                                        node.style.color = '#e2e8f0';
                                    }
                                }
                            }
                        },
                        beforeEnter: function() {
                            // Ensure new paragraphs have the right color
                            const selection = this.selection;
                            if (selection.current()) {
                                const current = selection.current();
                                if (current && current.style) {
                                    current.style.color = '#e2e8f0';
                                }
                            }
                        }
                    }
                });
                } catch (error) {
                    console.error('[ArtifactsLoader] Error initializing Jodit editor:', error);
                    if (error.message && error.message.includes('plugin')) {
                        showToast('Editor initialization error: ' + error.message, 'error');
                    } else {
                        showToast('Failed to initialize editor', 'error');
                    }
                    // Fallback to textarea
                    const fallbackTextarea = document.createElement('textarea');
                    fallbackTextarea.id = 'fallback-editor';
                    fallbackTextarea.className = 'artifact-editor';
                    fallbackTextarea.value = window.currentFileData.content;
                    fallbackTextarea.style.cssText = 'width: 100%; height: ' + viewerHeight + 'px; background: #1a1a1a; color: #e2e8f0; border: 1px solid #333; padding: 20px; font-family: monospace;';
                    editorContainer.innerHTML = '';
                    editorContainer.appendChild(fallbackTextarea);
                    window.currentWysiwygEditor = {
                        value: fallbackTextarea.value,
                        get value() { return fallbackTextarea.value; },
                        set value(val) { fallbackTextarea.value = val; }
                    };
                    return;
                }
                
                // Set initial content
                window.currentWysiwygEditor.value = initialHTML;
                
                // Start auto-save timer
                startAutoSave();
                
                // Reset unsaved changes flag
                hasUnsavedChanges = false;
                
                // Force text color after content is set
                setTimeout(() => {
                    const editorBody = window.currentWysiwygEditor.editor;
                    if (editorBody) {
                        editorBody.style.color = '#e2e8f0';
                        // Apply color to all existing elements
                        const allElements = editorBody.querySelectorAll('*');
                        allElements.forEach(el => {
                            if (!el.style.color || el.style.color === '') {
                                el.style.color = '#e2e8f0';
                            }
                        });
                    }
                }, 100);
                
                // Apply custom dark theme styles
                const style = document.createElement('style');
                style.textContent = `
                    /* Jodit Dark Theme Overrides */
                    .jodit-container:not(.jodit_inline) {
                        border: 1px solid #333 !important;
                        background: #1a1a1a !important;
                        height: 100% !important;
                    }
                    
                    .jodit-toolbar__box {
                        background: #2a2a2a !important;
                        border-bottom: 1px solid #333 !important;
                    }
                    
                    .jodit-toolbar-button {
                        color: #e2e8f0 !important;
                    }
                    
                    .jodit-toolbar-button:hover {
                        background: #333 !important;
                    }
                    
                    .jodit-toolbar-button:active,
                    .jodit-toolbar-button[aria-pressed="true"] {
                        background: #8b5cf6 !important;
                    }
                    
                    .jodit-wysiwyg {
                        background: #1a1a1a !important;
                        color: #e2e8f0 !important;
                        padding: 20px !important;
                        min-height: calc(100% - 60px) !important;
                        line-height: 1.6 !important;
                    }
                    
                    /* Fix list formatting */
                    .jodit-wysiwyg ul,
                    .jodit-wysiwyg ol {
                        margin: 1em 0 !important;
                        padding-left: 2em !important;
                        line-height: 1.6 !important;
                    }
                    
                    .jodit-wysiwyg li {
                        margin: 0.5em 0 !important;
                        line-height: 1.6 !important;
                    }
                    
                    /* Fix paragraph spacing */
                    .jodit-wysiwyg p {
                        margin: 1em 0 !important;
                        line-height: 1.6 !important;
                    }
                    
                    /* Fix heading spacing */
                    .jodit-wysiwyg h1,
                    .jodit-wysiwyg h2,
                    .jodit-wysiwyg h3,
                    .jodit-wysiwyg h4,
                    .jodit-wysiwyg h5,
                    .jodit-wysiwyg h6 {
                        margin-top: 1.5em !important;
                        margin-bottom: 0.5em !important;
                        line-height: 1.3 !important;
                    }
                    
                    /* First heading should not have top margin */
                    .jodit-wysiwyg > h1:first-child,
                    .jodit-wysiwyg > h2:first-child,
                    .jodit-wysiwyg > h3:first-child {
                        margin-top: 0 !important;
                    }
                    
                    .jodit-wysiwyg,
                    .jodit-wysiwyg * {
                        color: #e2e8f0 !important;
                    }
                    
                    .jodit-wysiwyg p,
                    .jodit-wysiwyg div,
                    .jodit-wysiwyg span {
                        color: #e2e8f0 !important;
                    }
                    
                    .jodit-wysiwyg h1,
                    .jodit-wysiwyg h2,
                    .jodit-wysiwyg h3,
                    .jodit-wysiwyg h4,
                    .jodit-wysiwyg h5,
                    .jodit-wysiwyg h6 {
                        color: #e2e8f0 !important;
                    }
                    
                    .jodit-wysiwyg table {
                        border-collapse: collapse !important;
                        width: 100% !important;
                        margin: 1.5em 0 !important;
                    }
                    
                    .jodit-wysiwyg table td,
                    .jodit-wysiwyg table th {
                        border: 1px solid #444 !important;
                        padding: 10px 15px !important;
                        color: #e2e8f0 !important;
                        line-height: 1.5 !important;
                        vertical-align: top !important;
                    }
                    
                    .jodit-wysiwyg table th {
                        background: #2a2a2a !important;
                        font-weight: bold !important;
                    }
                    
                    .jodit-wysiwyg blockquote {
                        border-left: 4px solid #8b5cf6 !important;
                        background: rgba(139, 92, 246, 0.1) !important;
                        padding: 10px 20px !important;
                        margin: 10px 0 !important;
                        color: #e2e8f0 !important;
                    }
                    
                    .jodit-wysiwyg pre {
                        background: #0a0a0a !important;
                        border: 1px solid #333 !important;
                        border-radius: 4px !important;
                        padding: 1em !important;
                        color: #e2e8f0 !important;
                    }
                    
                    .jodit-wysiwyg code {
                        background: #2a2a2a !important;
                        color: #e2e8f0 !important;
                        padding: 0.2em 0.4em !important;
                        border-radius: 3px !important;
                    }
                    
                    .jodit-wysiwyg a {
                        color: #60a5fa !important;
                    }
                    
                    /* Status bar */
                    .jodit-status-bar {
                        background: #2a2a2a !important;
                        border-top: 1px solid #333 !important;
                        color: #9ca3af !important;
                    }
                    
                    /* Popup and dropdown styles */
                    .jodit-popup__content {
                        background: #2a2a2a !important;
                        border: 1px solid #444 !important;
                        color: #e2e8f0 !important;
                    }
                    
                    .jodit-dropdown__content {
                        background: #2a2a2a !important;
                        border: 1px solid #444 !important;
                    }
                    
                    .jodit-dropdown__item {
                        color: #e2e8f0 !important;
                    }
                    
                    .jodit-dropdown__item:hover {
                        background: #333 !important;
                    }
                    
                    /* Table selector */
                    .jodit-toolbar-button__button[aria-controls*="table"] {
                        color: #e2e8f0 !important;
                    }
                    
                    /* Color picker */
                    .jodit-color-picker__box {
                        background: #2a2a2a !important;
                        border: 1px solid #444 !important;
                    }
                    
                    /* Icons */
                    .jodit-icon {
                        fill: #e2e8f0 !important;
                    }
                    
                    .jodit-toolbar-button:hover .jodit-icon {
                        fill: #fff !important;
                    }
                    
                    .jodit-toolbar-button[aria-pressed="true"] .jodit-icon {
                        fill: #fff !important;
                    }
                `;
                document.head.appendChild(style);
                
                // Focus the editor
                window.currentWysiwygEditor.focus();
                
                // Additional style injection to ensure visibility
                const additionalStyles = document.createElement('style');
                additionalStyles.textContent = `
                    .jodit-wysiwyg[contenteditable="true"] {
                        color: #e2e8f0 !important;
                    }
                    
                    .jodit-wysiwyg[contenteditable="true"] * {
                        color: inherit !important;
                    }
                    
                    /* Force text color for all possible elements */
                    .jodit-wysiwyg p,
                    .jodit-wysiwyg div,
                    .jodit-wysiwyg span,
                    .jodit-wysiwyg h1,
                    .jodit-wysiwyg h2,
                    .jodit-wysiwyg h3,
                    .jodit-wysiwyg h4,
                    .jodit-wysiwyg h5,
                    .jodit-wysiwyg h6,
                    .jodit-wysiwyg li,
                    .jodit-wysiwyg td,
                    .jodit-wysiwyg th,
                    .jodit-wysiwyg a,
                    .jodit-wysiwyg strong,
                    .jodit-wysiwyg em,
                    .jodit-wysiwyg u,
                    .jodit-wysiwyg s {
                        color: #e2e8f0 !important;
                    }
                `;
                document.head.appendChild(additionalStyles);
            };
            
            
            // Save file content
            const saveFileContent = async (isAutoSave = false) => {
                if (!window.currentWysiwygEditor || !window.currentFileData) {
                    console.error('[ArtifactsLoader] Missing editor or file data');
                    return;
                }
                
                // Get project ID
                const projectId = getCurrentProjectId();
                if (!projectId) {
                    console.error('[ArtifactsLoader] No project ID available');
                    showToast('Error: No project ID available', 'error');
                    return;
                }
                
                // Show saving indicator
                const saveButton = document.getElementById('viewer-save');
                let originalText = saveButton ? saveButton.innerHTML : '';
                
                if (isAutoSave) {
                    // For auto-save, show a subtle indicator
                    const autoSaveIndicator = document.getElementById('auto-save-indicator') || createAutoSaveIndicator();
                    autoSaveIndicator.style.display = 'inline-block';
                    autoSaveIndicator.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Auto-saving...';
                } else {
                    // For manual save, update the save button
                    if (saveButton) {
                        originalText = saveButton.innerHTML;
                        saveButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
                        saveButton.disabled = true;
                    }
                }
                
                try {
                    // Get HTML content from Jodit editor
                    const htmlContent = window.currentWysiwygEditor.value;
                    
                    // Convert HTML back to markdown
                    let content = htmlContent;
                    
                    // Load Turndown if not available for better conversion
                    if (!window.TurndownService) {
                        // Load Turndown dynamically
                        await new Promise((resolve) => {
                            const script = document.createElement('script');
                            script.src = 'https://unpkg.com/turndown/dist/turndown.js';
                            script.onload = resolve;
                            document.head.appendChild(script);
                        });
                    }
                    
                    if (window.TurndownService) {
                        const turndownService = new TurndownService({
                            headingStyle: 'atx',
                            codeBlockStyle: 'fenced',
                            bulletListMarker: '-'
                        });
                        
                        // Add table support using the correct plugin format
                        turndownService.use(function(service) {
                            service.addRule('table', {
                                filter: 'table',
                                replacement: function(content, node) {
                                    // Convert HTML table back to markdown table
                                    const rows = Array.from(node.querySelectorAll('tr'));
                                    if (rows.length === 0) return '';
                                    
                                    let markdown = '';
                                    rows.forEach((row, index) => {
                                        const cells = Array.from(row.querySelectorAll('td, th'));
                                        markdown += '| ' + cells.map(cell => cell.textContent.trim()).join(' | ') + ' |\n';
                                        
                                        // Add separator after header row
                                        if (index === 0) {
                                            markdown += '|' + cells.map(() => '---').join('|') + '|\n';
                                        }
                                    });
                                    
                                    return '\n' + markdown + '\n';
                                }
                            });
                        });
                        
                        content = turndownService.turndown(htmlContent);
                    } else {
                        // Simple HTML to markdown conversion
                        content = htmlContent
                            .replace(/<h1[^>]*>(.*?)<\/h1>/gi, '# $1\n')
                            .replace(/<h2[^>]*>(.*?)<\/h2>/gi, '## $1\n')
                            .replace(/<h3[^>]*>(.*?)<\/h3>/gi, '### $1\n')
                            .replace(/<h4[^>]*>(.*?)<\/h4>/gi, '#### $1\n')
                            .replace(/<strong[^>]*>(.*?)<\/strong>/gi, '**$1**')
                            .replace(/<b[^>]*>(.*?)<\/b>/gi, '**$1**')
                            .replace(/<em[^>]*>(.*?)<\/em>/gi, '*$1*')
                            .replace(/<i[^>]*>(.*?)<\/i>/gi, '*$1*')
                            .replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, function(match, content) {
                                return content.replace(/<li[^>]*>(.*?)<\/li>/gi, '- $1\n');
                            })
                            .replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, function(match, content) {
                                let counter = 1;
                                return content.replace(/<li[^>]*>(.*?)<\/li>/gi, function(m, text) {
                                    return (counter++) + '. ' + text + '\n';
                                });
                            })
                            .replace(/<blockquote[^>]*>(.*?)<\/blockquote>/gi, '> $1\n')
                            .replace(/<br[^>]*>/gi, '\n')
                            .replace(/<p[^>]*>(.*?)<\/p>/gi, '$1\n\n')
                            .replace(/<[^>]+>/g, '')
                            .replace(/\n{3,}/g, '\n\n')
                            .trim();
                    }
                    
                    const { fileId, fileName, type } = window.currentFileData;
                    
                    // Determine the correct API endpoint based on file type
                    let url, method, body;
                    
                    if (type === 'prd') {
                        url = `/projects/${projectId}/api/prd?prd_name=${encodeURIComponent(fileName)}`;
                        method = 'POST';
                        body = JSON.stringify({ content: content });
                    } else if (type === 'implementation') {
                        url = `/projects/${projectId}/api/implementation`;
                        method = 'POST';
                        body = JSON.stringify({ content: content });
                    } else {
                        // For other file types, use the generic files API
                        // The type should match the file_type in the model (e.g., 'design', 'test', 'other')
                        const fileType = type || 'other';
                        url = `/projects/${projectId}/api/files?type=${fileType}&name=${encodeURIComponent(fileName)}`;
                        method = 'POST';
                        body = JSON.stringify({ content: content });
                    }
                    
                    
                    const response = await fetch(url, {
                        method: method,
                        headers: {
                            'Content-Type': 'application/json',
                            'X-CSRFToken': getCsrfToken(),
                        },
                        body: body
                    });
                    
                    
                    let data;
                    try {
                        data = await response.json();
                    } catch (e) {
                        console.error('[ArtifactsLoader] Failed to parse response:', e);
                        data = { success: false, error: 'Failed to parse server response' };
                    }
                    
                    if (data.success || response.ok) {
                        // Show toast with proper function
                        if (isAutoSave) {
                            // For auto-save, show subtle indicator
                            const autoSaveIndicator = document.getElementById('auto-save-indicator');
                            if (autoSaveIndicator) {
                                autoSaveIndicator.innerHTML = '<i class="fas fa-check"></i> Auto-saved';
                                setTimeout(() => {
                                    autoSaveIndicator.style.display = 'none';
                                }, 2000);
                            }
                        } else {
                            // For manual save, show toast
                            if (typeof showToast === 'function') {
                                showToast('File saved successfully', 'success');
                            } else if (window.showToast && typeof window.showToast === 'function') {
                                window.showToast('File saved successfully', 'success');
                            } else {
                                alert('File saved successfully');
                            }
                        }
                        window.currentFileData.content = content;
                        
                        // Also save the file ID if it was created
                        if (data.file_id) {
                            window.currentFileData.fileId = data.file_id;
                        }
                        
                        // Exit edit mode and refresh view (only for manual save)
                        if (!isAutoSave) {
                            cancelEditMode(true);
                        }
                    } else {
                        console.error('[ArtifactsLoader] Save error:', data);
                        const errorMsg = 'Failed to save file: ' + (data.error || 'Unknown error');
                        
                        if (isAutoSave) {
                            console.error('[AutoSave] Auto-save failed:', errorMsg);
                            const autoSaveIndicator = document.getElementById('auto-save-indicator');
                            if (autoSaveIndicator) {
                                autoSaveIndicator.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Auto-save failed';
                                autoSaveIndicator.style.color = '#ef4444';
                                setTimeout(() => {
                                    autoSaveIndicator.style.display = 'none';
                                    autoSaveIndicator.style.color = '';
                                }, 3000);
                            }
                        } else {
                            if (typeof showToast === 'function') {
                                showToast(errorMsg, 'error');
                            } else if (window.showToast && typeof window.showToast === 'function') {
                                window.showToast(errorMsg, 'error');
                            } else {
                                alert(errorMsg);
                            }
                        }
                    }
                } catch (error) {
                    console.error('[ArtifactsLoader] Error saving file:', error);
                    const errorMsg = 'Failed to save file: ' + error.message;
                    
                    if (isAutoSave) {
                        console.error('[AutoSave] Auto-save error:', error);
                        const autoSaveIndicator = document.getElementById('auto-save-indicator');
                        if (autoSaveIndicator) {
                            autoSaveIndicator.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Auto-save failed';
                            autoSaveIndicator.style.color = '#ef4444';
                            setTimeout(() => {
                                autoSaveIndicator.style.display = 'none';
                                autoSaveIndicator.style.color = '';
                            }, 3000);
                        }
                    } else {
                        if (typeof showToast === 'function') {
                            showToast(errorMsg, 'error');
                        } else if (window.showToast && typeof window.showToast === 'function') {
                            window.showToast(errorMsg, 'error');
                        } else {
                            alert(errorMsg);
                        }
                    }
                } finally {
                    if (!isAutoSave && saveButton) {
                        saveButton.innerHTML = originalText;
                        saveButton.disabled = false;
                    }
                }
            };
            
            // Cancel edit mode
            const cancelEditMode = (skipConfirm = false) => {
                if (!skipConfirm && window.currentWysiwygEditor && hasUnsavedChanges) {
                    if (!confirm('Are you sure you want to cancel? Any unsaved changes will be lost.')) {
                        return;
                    }
                }
                
                // Stop auto-save timer
                stopAutoSave();
                
                // Clear reference
                if (window.currentWysiwygEditor) {
                    window.currentWysiwygEditor = null;
                }
                
                // Remove the editor container
                const editorContainer = document.getElementById('wysiwyg-editor');
                if (editorContainer) {
                    editorContainer.remove();
                }
                
                // Show the viewer-content again
                const viewerContent = document.querySelector('.viewer-content');
                if (viewerContent) {
                    viewerContent.style.display = '';
                }
                
                // Hide save/cancel buttons
                const saveButton = document.getElementById('viewer-save');
                const cancelButton = document.getElementById('viewer-cancel');
                if (saveButton) saveButton.style.display = 'none';
                if (cancelButton) cancelButton.style.display = 'none';
                
                // Show original buttons
                const editButton = document.getElementById('viewer-edit');
                const copyButton = document.getElementById('viewer-copy');
                const versionButton = document.getElementById('viewer-versions');
                const optionsButton = document.getElementById('viewer-options');
                if (editButton) editButton.style.display = 'flex';
                if (copyButton) copyButton.style.display = 'flex';
                if (versionButton) versionButton.style.display = 'flex';
                if (optionsButton) optionsButton.style.display = 'flex';
                
                // Refresh the file view
                if (window.currentFileData) {
                    viewFileContent(window.currentFileData.fileId, window.currentFileData.fileName);
                }
            };
            
            // Show version history in side drawer
            const showVersionHistory = async (fileId) => {
                const projectId = getCurrentProjectId();
                if (!projectId || !fileId) {
                    showToast('Error: Missing project or file ID', 'error');
                    return;
                }
                
                // Check if drawer already exists for this file
                const existingDrawer = document.querySelector('.version-drawer');
                if (existingDrawer && existingDrawer.dataset.fileId === String(fileId)) {
                    // Drawer already open for this file, do nothing
                    return;
                } else if (existingDrawer) {
                    // Close existing drawer for different file
                    window.closeVersionDrawer();
                }
                
                try {
                    const response = await fetch(`/projects/${projectId}/api/files/${fileId}/versions`, {
                        method: 'GET',
                        headers: {
                            'Content-Type': 'application/json',
                            'X-CSRFToken': getCsrfToken(),
                        }
                    });
                    
                    const data = await response.json();
                    if (!response.ok) {
                        throw new Error(data.error || 'Failed to load versions');
                    }
                    
                    
                    // Get filename from current file data
                    const fileName = window.currentFileData ? window.currentFileData.fileName : 'Unknown File';
                    
                    // Create version history drawer with fresh data
                    createVersionHistoryDrawer(fileId, fileName, data.versions || []);
                    
                } catch (error) {
                    console.error('[ArtifactsLoader] Error loading versions:', error);
                    showToast('Failed to load version history', 'error');
                }
            };
            
            // Create version history drawer
            const createVersionHistoryDrawer = (fileId, fileName, versions) => {
                
                // Remove existing drawer and overlay if any
                const existingDrawer = document.querySelector('.version-drawer');
                const existingOverlay = document.querySelector('.version-drawer-overlay');
                if (existingDrawer) {
                    existingDrawer.remove();
                }
                if (existingOverlay) {
                    existingOverlay.remove();
                }

                const drawer = document.createElement('div');
                drawer.className = 'version-drawer';
                
                // Group versions by date
                const versionsByDate = {};
                const today = new Date().toDateString();
                const yesterday = new Date(Date.now() - 86400000).toDateString();
                
                // Make sure we're using fresh version data
                const fileVersions = [...versions]; // Create a copy to avoid reference issues
                
                fileVersions.forEach(version => {
                    const versionDate = new Date(version.createdAt);
                    const dateStr = versionDate.toDateString();
                    let groupLabel;
                    
                    if (dateStr === today) {
                        groupLabel = 'Today';
                    } else if (dateStr === yesterday) {
                        groupLabel = 'Yesterday';
                    } else {
                        groupLabel = versionDate.toLocaleDateString('en-US', { 
                            month: 'short', 
                            day: 'numeric',
                            year: versionDate.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined
                        });
                    }
                    
                    if (!versionsByDate[groupLabel]) {
                        versionsByDate[groupLabel] = [];
                    }
                    versionsByDate[groupLabel].push(version);
                });
                
                drawer.innerHTML = `
                    <div class="version-drawer-header">
                        <h5>Version History</h5>
                        <button class="btn btn-ghost btn-sm" onclick="closeVersionDrawer()">
                            <i class="fas fa-times"></i>
                        </button>
                    </div>
                    <div class="version-drawer-subheader">
                        <span class="file-name">${fileName}</span>
                        <span class="version-count">${fileVersions.length} version${fileVersions.length !== 1 ? 's' : ''}</span>
                    </div>
                    <div class="version-drawer-content">
                        ${fileVersions.length === 0 ? '<p class="no-versions">No version history available.</p>' : 
                            Object.entries(versionsByDate).map(([date, dateVersions]) => `
                                <div class="version-date-group">
                                    <div class="version-date-label">${date}</div>
                                    ${dateVersions.map(version => {
                                        const versionDate = new Date(version.createdAt);
                                        const timeStr = versionDate.toLocaleTimeString('en-US', {
                                            hour: 'numeric',
                                            minute: '2-digit',
                                            hour12: true
                                        });
                                        const isCurrentVersion = version.versionNumber === fileVersions[0].versionNumber;

                                        return `
                                            <div class="version-item ${isCurrentVersion ? 'current-version' : ''}"
                                                 onclick="selectVersion(${fileId}, ${version.versionNumber}, this)">
                                                <div class="version-item-content">
                                                    <div class="version-item-header">
                                                        <span class="version-time">${timeStr}</span>
                                                        ${isCurrentVersion ? '<span class="current-badge">Current</span>' : ''}
                                                    </div>
                                                    <div class="version-item-info">
                                                        <span class="version-number">Version ${version.versionNumber}</span>
                                                        ${version.createdById ? `<span class="version-author">${version.createdById}</span>` : ''}
                                                    </div>
                                                    ${version.changeDescription ?
                                                        `<div class="version-description">${version.changeDescription}</div>` : ''}
                                                </div>
                                                <div class="version-item-actions">
                                                    <button class="btn btn-ghost btn-sm" title="View this version"
                                                            onclick="event.stopPropagation(); viewVersion(${fileId}, ${version.versionNumber})">
                                                        <i class="fas fa-eye"></i>
                                                    </button>
                                                    ${!isCurrentVersion ? `
                                                        <button class="btn btn-ghost btn-sm" title="Restore this version"
                                                                onclick="event.stopPropagation(); restoreVersion(${fileId}, ${version.versionNumber}, '${fileName.replace(/'/g, "\\'")}')">
                                                            <i class="fas fa-undo"></i>
                                                        </button>
                                                    ` : ''}
                                                </div>
                                            </div>
                                        `;
                                    }).join('')}
                                </div>
                            `).join('')
                        }
                    </div>
                `;
                
                document.body.appendChild(drawer);
                
                // Add styles if not already present
                addVersionDrawerStyles();
                
                // Create overlay for click outside functionality
                let overlay = document.querySelector('.version-drawer-overlay');
                if (!overlay) {
                    overlay = document.createElement('div');
                    overlay.className = 'version-drawer-overlay';
                    document.body.appendChild(overlay);
                }
                
                // Open drawer with animation
                setTimeout(() => {
                    drawer.classList.add('open');
                    overlay.classList.add('active');
                }, 10);
                
                // Store current file ID in drawer for verification
                drawer.dataset.fileId = String(fileId);
                
                // Close drawer function
                const closeDrawer = () => {
                    const drawer = document.querySelector('.version-drawer');
                    const overlay = document.querySelector('.version-drawer-overlay');
                    if (drawer) {
                        drawer.classList.remove('open');
                        if (overlay) overlay.classList.remove('active');
                        setTimeout(() => {
                            drawer.remove();
                            if (overlay) overlay.remove();
                        }, 300);
                    }
                };
                
                // Attach global functions for drawer
                window.closeVersionDrawer = closeDrawer;
                
                // Click outside to close
                overlay.addEventListener('click', closeDrawer);
                
                // ESC key to close
                const escHandler = (e) => {
                    if (e.key === 'Escape') {
                        closeDrawer();
                        document.removeEventListener('keydown', escHandler);
                    }
                };
                document.addEventListener('keydown', escHandler);
                
                window.selectVersion = (fileId, versionNumber, element) => {
                    // Remove previous selection
                    document.querySelectorAll('.version-item.selected').forEach(item => {
                        item.classList.remove('selected');
                    });
                    
                    // Add selection to clicked item
                    element.classList.add('selected');
                    
                    // View the version
                    viewVersion(fileId, versionNumber);
                };
                
                window.viewVersion = viewVersion;
                window.restoreVersion = restoreVersion;
            };
            
            // Add version drawer styles
            const addVersionDrawerStyles = () => {
                if (!document.querySelector('#versionDrawerStyles')) {
                    const style = document.createElement('style');
                    style.id = 'versionDrawerStyles';
                    style.textContent = `
                        .version-drawer {
                            position: fixed;
                            top: 0;
                            right: -400px;
                            width: 400px;
                            height: 100%;
                            background: #1a1a1a;
                            box-shadow: -2px 0 10px rgba(0,0,0,0.5);
                            z-index: 2050;
                            display: flex;
                            flex-direction: column;
                            transition: right 0.3s ease;
                        }
                        
                        .version-drawer.open {
                            right: 0;
                        }
                        
                        .version-drawer-header {
                            display: flex;
                            align-items: center;
                            justify-content: space-between;
                            padding: 1rem 1.5rem;
                            border-bottom: 1px solid #333;
                            background: #0a0a0a;
                        }
                        
                        .version-drawer-header h5 {
                            margin: 0;
                            font-size: 1.1rem;
                            font-weight: 600;
                            color: #e2e8f0;
                        }
                        
                        .version-drawer-subheader {
                            display: flex;
                            align-items: center;
                            justify-content: space-between;
                            padding: 0.75rem 1.5rem;
                            border-bottom: 1px solid #333;
                            background: #1a1a1a;
                        }
                        
                        .version-drawer-subheader .file-name {
                            font-weight: 500;
                            color: #94a3b8;
                            font-size: 0.9rem;
                        }
                        
                        .version-drawer-subheader .version-count {
                            font-size: 0.85rem;
                            color: #64748b;
                        }
                        
                        .version-drawer-content {
                            flex: 1;
                            overflow-y: auto;
                            padding: 1rem 0;
                        }
                        
                        .version-date-group {
                            margin-bottom: 1.5rem;
                        }
                        
                        .version-date-label {
                            font-size: 0.75rem;
                            font-weight: 600;
                            color: #64748b;
                            text-transform: uppercase;
                            letter-spacing: 0.5px;
                            padding: 0 1.5rem;
                            margin-bottom: 0.5rem;
                        }
                        
                        .version-item {
                            display: flex;
                            align-items: center;
                            justify-content: space-between;
                            padding: 0.75rem 1.5rem;
                            cursor: pointer;
                            transition: all 0.2s ease;
                            border-left: 3px solid transparent;
                        }
                        
                        .version-item:hover {
                            background-color: #262626;
                        }
                        
                        .version-item.selected {
                            background-color: #1e293b;
                            border-left-color: #3b82f6;
                        }
                        
                        .version-item.current-version {
                            background-color: #1e1e2e;
                        }
                        
                        .version-item-content {
                            flex: 1;
                            min-width: 0;
                        }
                        
                        .version-item-header {
                            display: flex;
                            align-items: center;
                            gap: 0.5rem;
                            margin-bottom: 0.25rem;
                        }
                        
                        .version-time {
                            font-size: 0.875rem;
                            font-weight: 500;
                            color: #e2e8f0;
                        }
                        
                        .current-badge {
                            font-size: 0.7rem;
                            font-weight: 600;
                            color: #3b82f6;
                            background: #1e293b;
                            padding: 0.125rem 0.5rem;
                            border-radius: 10px;
                            text-transform: uppercase;
                        }
                        
                        .version-item-info {
                            display: flex;
                            align-items: center;
                            gap: 0.5rem;
                            font-size: 0.8rem;
                            color: #94a3b8;
                        }
                        
                        .version-number {
                            font-weight: 500;
                        }
                        
                        .version-author::before {
                            content: '•';
                            margin-right: 0.5rem;
                        }
                        
                        .version-description {
                            font-size: 0.8rem;
                            color: #64748b;
                            margin-top: 0.25rem;
                            white-space: nowrap;
                            overflow: hidden;
                            text-overflow: ellipsis;
                        }
                        
                        .version-item-actions {
                            display: flex;
                            gap: 0.25rem;
                            opacity: 0;
                            transition: opacity 0.2s ease;
                        }
                        
                        .version-item:hover .version-item-actions {
                            opacity: 1;
                        }
                        
                        .btn-ghost {
                            background: transparent;
                            border: none;
                            color: #64748b;
                            padding: 0.25rem 0.5rem;
                            border-radius: 4px;
                            transition: all 0.2s ease;
                        }
                        
                        .btn-ghost:hover {
                            background: #334155;
                            color: #94a3b8;
                        }
                        
                        .no-versions {
                            text-align: center;
                            color: #64748b;
                            padding: 2rem;
                        }
                        
                        /* Overlay for click outside */
                        .version-drawer-overlay {
                            position: fixed;
                            top: 0;
                            left: 0;
                            right: 0;
                            bottom: 0;
                            background: rgba(0, 0, 0, 0.5);
                            z-index: 2049;
                            opacity: 0;
                            visibility: hidden;
                            transition: opacity 0.3s ease, visibility 0.3s ease;
                        }
                        
                        .version-drawer-overlay.active {
                            opacity: 1;
                            visibility: visible;
                        }
                    `;
                    document.head.appendChild(style);
                }
            };
            
            // View specific version
            const viewVersion = async (fileId, versionNumber) => {
                const projectId = getCurrentProjectId();
                if (!projectId || !fileId) return;
                
                try {
                    const response = await fetch(`/projects/${projectId}/api/files/${fileId}/versions/${versionNumber}`, {
                        method: 'GET',
                        headers: {
                            'Content-Type': 'application/json',
                            'X-CSRFToken': getCsrfToken(),
                        }
                    });
                    
                    const data = await response.json();
                    if (!data.success) {
                        throw new Error(data.error || 'Failed to load version');
                    }
                    
                    // Show version content in viewer
                    const viewerMarkdown = document.getElementById('viewer-markdown');
                    if (viewerMarkdown) {
                        // Add version notice
                        const versionNotice = document.createElement('div');
                        versionNotice.style.cssText = `
                            background: #333;
                            border: 1px solid #8b5cf6;
                            padding: 10px 15px;
                            margin-bottom: 20px;
                            border-radius: 6px;
                            color: #e2e8f0;
                            display: flex;
                            justify-content: space-between;
                            align-items: center;
                        `;
                        versionNotice.innerHTML = `
                            <span><i class="fas fa-info-circle"></i> Viewing version ${versionNumber} from ${new Date(data.version.createdAt).toLocaleDateString()}</span>
                            <button id="close-version-view" style="background: #8b5cf6; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer;">
                                Back to Current
                            </button>
                        `;
                        
                        // Render version content
                        viewerMarkdown.innerHTML = '';
                        viewerMarkdown.appendChild(versionNotice);
                        
                        const contentDiv = document.createElement('div');
                        if (typeof marked !== 'undefined') {
                            contentDiv.innerHTML = marked.parse(data.version.content);
                        } else {
                            contentDiv.innerHTML = data.version.content.replace(/\n/g, '<br>');
                        }
                        viewerMarkdown.appendChild(contentDiv);
                        
                        // Style the viewer for version view
                        viewerMarkdown.style.opacity = '0.95';
                        
                        // Back to current button
                        document.getElementById('close-version-view').addEventListener('click', () => {
                            viewFileContent(fileId, window.currentFileData.fileName);
                        });
                    }
                    
                } catch (error) {
                    console.error('[ArtifactsLoader] Error viewing version:', error);
                    showToast('Failed to load version', 'error');
                }
            };
            
            // Restore version
            const restoreVersion = async (fileId, versionNumber) => {
                const projectId = getCurrentProjectId();
                if (!projectId || !fileId) return;
                
                try {
                    const response = await fetch(`/projects/${projectId}/api/files/${fileId}/versions/${versionNumber}/restore`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'X-CSRFToken': getCsrfToken(),
                        }
                    });
                    
                    const data = await response.json();
                    if (!data.success) {
                        throw new Error(data.error || 'Failed to restore version');
                    }
                    
                    showToast(data.message, 'success');
                    // Close the version drawer
                    closeVersionDrawer();
                    // Reload the file content
                    viewFileContent(fileId, window.currentFileData.fileName);
                    
                } catch (error) {
                    console.error('[ArtifactsLoader] Error restoring version:', error);
                    showToast('Failed to restore version', 'error');
                }
            };
            
            // Delete file
            const deleteFile = (fileId) => {
                // Get the file information from the DOM data attributes
                const fileItem = document.querySelector(`[data-file-id="${fileId}"]`);
                let fileType = 'other';
                let fileName = '';
                
                if (fileItem) {
                    // Use data attributes which have the actual backend values
                    fileType = fileItem.dataset.fileType || 'other';
                    fileName = fileItem.dataset.fileName || '';
                    
                    console.log('[ArtifactsLoader] Delete - Using data attributes:', {
                        fileType: fileType,
                        fileName: fileName
                    });
                }
                
                console.log('[ArtifactsLoader] Deleting file:', {
                    fileId: fileId,
                    fileName: fileName,
                    fileType: fileType,
                    url: `/projects/${projectId}/api/files?type=${fileType}&name=${encodeURIComponent(fileName)}`
                });

                // Use the unified files API with query parameters
                fetch(`/projects/${projectId}/api/files?type=${fileType}&name=${encodeURIComponent(fileName)}`, {
                    method: 'DELETE',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': getCsrfToken(),
                    }
                })
                .then(response => response.json())
                .then(data => {
                    if (data.success) {
                        showToast('File deleted successfully', 'success');
                        // Go back to file browser
                        const fileBrowserViewer = document.getElementById('filebrowser-viewer');
                        const fileBrowserMain = document.getElementById('filebrowser-main');
                        if (fileBrowserViewer && fileBrowserMain) {
                            fileBrowserViewer.style.display = 'none';
                            fileBrowserMain.style.display = 'flex';
                        }
                        fetchFiles(currentPage);
                    } else {
                        showToast(data.error || 'Failed to delete file', 'error');
                    }
                })
                .catch(error => {
                    console.error('[ArtifactsLoader] Error deleting file:', error);
                    showToast('Failed to delete file', 'error');
                });
            };
            
            // Archive file (for now, same as delete but could be different)
            const archiveFile = (fileId) => {
                // In a real implementation, you'd have a separate archive endpoint
                // For now, we'll just show a message
                showToast('Archive feature coming soon', 'info');
            };
            
            // Copy file content to clipboard
            const copyFileContent = (fileId) => {
                fetch(`/projects/${projectId}/api/files/${fileId}/content`, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': getCsrfToken(),
                    }
                })
                .then(response => response.json())
                .then(data => {
                    if (data.content) {
                        copyToClipboard(data.content);
                        showToast('Content copied to clipboard!', 'success');
                    }
                })
                .catch(error => {
                    console.error('[ArtifactsLoader] Error copying file content:', error);
                    showToast('Failed to copy file content', 'error');
                });
            };
            
            // Event listeners for search and filters
            if (fileSearch) {
                fileSearch.addEventListener('input', function() {
                    currentSearch = this.value;
                    
                    // Debounce search
                    clearTimeout(searchTimeout);
                    searchTimeout = setTimeout(() => {
                        currentPage = 1;
                        fetchFiles(currentPage);
                    }, 300);
                });
            }
            
            if (fileTypeFilter) {
                fileTypeFilter.addEventListener('change', function() {
                    currentType = this.value;
                    currentPage = 1;
                    fetchFiles(currentPage);
                });
            }
            
            if (refreshButton) {
                refreshButton.addEventListener('click', function() {
                    fetchFiles(currentPage);
                });
            }
            
            // Viewer event listeners
            if (viewerBack) {
                viewerBack.addEventListener('click', async function() {
                    // Check if we're in edit mode with unsaved changes
                    if (window.currentWysiwygEditor && hasUnsavedChanges) {
                        // Auto-save before going back
                        await saveFileContent(true); // true for auto-save
                    }
                    
                    // If still in edit mode, cancel it without refreshing
                    if (window.currentWysiwygEditor) {
                        // Stop auto-save timer
                        if (window.autoSaveTimer) {
                            clearInterval(window.autoSaveTimer);
                            window.autoSaveTimer = null;
                        }
                        
                        // Clear reference
                        window.currentWysiwygEditor = null;
                        
                        // Remove the editor container
                        const editorContainer = document.getElementById('wysiwyg-editor');
                        if (editorContainer) {
                            editorContainer.remove();
                        }
                        
                        // Show viewer content again
                        const viewerContent = document.querySelector('.viewer-content');
                        if (viewerContent) {
                            viewerContent.style.display = '';
                        }
                        
                        // Hide save/cancel buttons
                        const saveButton = document.getElementById('viewer-save');
                        const cancelButton = document.getElementById('viewer-cancel');
                        if (saveButton) saveButton.style.display = 'none';
                        if (cancelButton) cancelButton.style.display = 'none';
                        
                        // Show original buttons
                        const editButton = document.getElementById('viewer-edit');
                        const copyButton = document.getElementById('viewer-copy');
                        const versionButton = document.getElementById('viewer-versions');
                        const optionsButton = document.getElementById('viewer-options');
                        if (editButton) editButton.style.display = 'flex';
                        if (copyButton) copyButton.style.display = 'flex';
                        if (versionButton) versionButton.style.display = 'flex';
                        if (optionsButton) optionsButton.style.display = 'flex';
                    }
                    
                    // Navigate back to file list
                    fileBrowserViewer.style.display = 'none';
                    fileBrowserMain.style.display = 'flex';
                    
                    // Refresh the file list
                    fetchFiles(currentPage);
                });
            }
            
            // Event listeners for viewer buttons are now attached when buttons are created dynamically
            
            // Initial load
            fetchFiles(1);
        } // End of loadFileBrowser function
    }; // End of ArtifactsLoader object

    // ArtifactsLoader is now ready to use
    
    // Add event handlers for custom PRD selector
    setTimeout(() => {
        const prdSelector = document.getElementById('prd-selector');
        const selectorButton = document.getElementById('prd-selector-button');
        const selectorDropdown = document.getElementById('prd-selector-dropdown');
        const selectorText = document.getElementById('prd-selector-text');
        
        // Handle custom dropdown toggle
        if (selectorButton) {
            selectorButton.addEventListener('click', function(e) {
                e.stopPropagation();
                const isOpen = selectorDropdown.style.display === 'block';
                
                if (isOpen) {
                    selectorDropdown.style.display = 'none';
                    selectorButton.classList.remove('active');
                } else {
                    selectorDropdown.style.display = 'block';
                    selectorButton.classList.add('active');
                }
            });
        }
        
        // Handle option selection
        document.addEventListener('click', function(e) {
            // Handle PRD selection
            if (e.target.classList.contains('prd-dropdown-option') || e.target.closest('.prd-dropdown-option')) {
                const optionEl = e.target.classList.contains('prd-dropdown-option') ? e.target : e.target.closest('.prd-dropdown-option');
                const selectedValue = optionEl.getAttribute('data-value');
                
                // Update UI
                if (selectorText) selectorText.textContent = selectedValue;
                if (prdSelector) prdSelector.value = selectedValue;
                
                // Update selected state
                document.querySelectorAll('.prd-dropdown-option').forEach(opt => {
                    opt.classList.remove('selected');
                });
                optionEl.classList.add('selected');
                
                // Close dropdown
                if (selectorDropdown) selectorDropdown.style.display = 'none';
                if (selectorButton) selectorButton.classList.remove('active');
                
                // Get project ID and load PRD
                const urlParams = new URLSearchParams(window.location.search);
                const urlProjectId = urlParams.get('project_id');
                let projectId = urlProjectId;
                
                if (!projectId) {
                    const pathMatch = window.location.pathname.match(/\/chat\/project\/([a-f0-9-]+)\//);
                    if (pathMatch && pathMatch[1]) {
                        projectId = pathMatch[1];
                    }
                }
                
                if (projectId && selectedValue) {
                    window.ArtifactsLoader.loadPRD(projectId, selectedValue);
                }
            }
        });
        
        // Close dropdown when clicking outside
        document.addEventListener('click', function(e) {
            if (!e.target.closest('.prd-selector-wrapper')) {
                if (selectorDropdown) selectorDropdown.style.display = 'none';
                if (selectorButton) selectorButton.classList.remove('active');
            }
        });
        
        // Handle keyboard navigation
        if (selectorButton) {
            selectorButton.addEventListener('keydown', function(e) {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectorButton.click();
                }
            });
        }
    }, 500); // Small delay to ensure elements are loaded

}); // End of DOMContentLoaded

// Global functions for checklist item editing (accessible from inline onclick handlers)
window.editChecklistItem = function(itemId) {
    const projectId = window.getCurrentProjectId ? window.getCurrentProjectId() : window.ArtifactsLoader?.getCurrentProjectId();
    if (!projectId) {
        console.error('[EditChecklistItem] No project ID available');
        alert('Unable to edit item: No project ID found');
        return;
    }

    // Fetch current checklist data
    fetch(`/projects/${projectId}/api/checklist/`)
        .then(response => response.json())
        .then(data => {
            const checklist = data.tickets || [];
            const item = checklist.find(i => i.id == itemId);

            if (!item) {
                alert('Checklist item not found');
                return;
            }

            const escapeHtml = (value) => {
                if (value === null || value === undefined) {
                    return '';
                }
                return String(value)
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;')
                    .replace(/'/g, '&#39;');
            };

            const formatStatusText = (value) => {
                if (!value) {
                    return 'OPEN';
                }
                return value.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase()).toUpperCase();
            };

            const formatTitleUpper = (value, fallback = '') => {
                const source = value || fallback;
                if (!source) {
                    return fallback.toUpperCase();
                }
                return String(source)
                    .toLowerCase()
                    .replace(/(^|\s|[_-])(\w)/g, (_, sep, char) => `${sep === '_' || sep === '-' ? ' ' : sep}${char.toUpperCase()}`)
                    .trim()
                    .toUpperCase();
            };

            // Create modal overlay
            const overlay = document.createElement('div');
            overlay.className = 'edit-checklist-overlay';
            overlay.style.cssText = 'position: fixed; inset: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(12px); background: rgba(5,7,12,0.55); z-index: 10000; padding: 24px;';

            // Create modal container
            const modal = document.createElement('div');
            modal.className = 'edit-checklist-modal';
            modal.style.cssText = 'background: rgba(30,30,30,0.88); border: 1px solid rgba(255,255,255,0.05); border-radius: 18px; max-width: 700px; width: 100%; max-height: 92vh; overflow-y: auto; box-shadow: 0 28px 60px rgba(0,0,0,0.55); color: #e2e8f0; padding: 32px; display: flex; flex-direction: column; gap: 24px;';

            const sanitizedDescription = escapeHtml(item.description || '');

            modal.innerHTML = `
                <header style="display: flex; flex-direction: column; gap: 12px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                        <div style="display: flex; flex-direction: column; gap: 4px;">
                            <span style="font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: rgba(148, 163, 184, 0.6);">Edit Ticket</span>
                            <h3 style="margin: 0; font-size: 22px; font-weight: 600; color: #f8fafc;">${escapeHtml(item.name || 'Checklist Item')}</h3>
                            <span style="font-size: 13px; color: rgba(203, 213, 225, 0.65);">Update ticket details to keep the plan in sync.</span>
                        </div>
                        <button type="button" id="close-edit-modal" style="width: 34px; height: 34px; border-radius: 10px; border: 1px solid rgba(148,163,184,0.2); background: rgba(148,163,184,0.09); color: #ccd3f6; display: flex; align-items: center; justify-content: center; cursor: pointer; font-size: 16px;">
                            <span style="transform: translateY(-1px);">×</span>
                        </button>
                    </div>
                    <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                        <span class="ticket-chip" style="padding: 6px 12px; min-height: 26px; border-radius: 9px; font-size: 11px; letter-spacing: 0.09em;">${formatStatusText(item.status)}</span>
                        <span class="ticket-chip" style="padding: 6px 12px; min-height: 26px; border-radius: 9px; font-size: 11px; letter-spacing: 0.09em;">${formatTitleUpper(item.complexity, 'Medium')}</span>
                        <span class="ticket-chip" style="padding: 6px 12px; min-height: 26px; border-radius: 9px; font-size: 11px; letter-spacing: 0.09em;">${formatTitleUpper(item.priority, 'Medium')}</span>
                    </div>
                </header>
                <form id="edit-checklist-form" style="display: flex; flex-direction: column; gap: 20px;">
                    <div style="display: flex; flex-direction: column; gap: 10px;">
                        <label style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: rgba(148,163,184,0.65);">Name *</label>
                        <input type="text" id="edit-name" value="${(item.name || '').replace(/"/g, '&quot;')}"
                            style="width: 100%; padding: 12px 14px; background: rgba(12,12,16,0.75); border: 1px solid rgba(71,85,105,0.45); color: #f8fafc; border-radius: 12px; font-size: 15px; font-weight: 500;" required>
                    </div>

                    <div style="display: flex; flex-direction: column; gap: 10px;">
                        <label style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: rgba(148,163,184,0.65);">Description</label>
                        <textarea id="edit-description" rows="6"
                            style="width: 100%; padding: 14px; background: rgba(12,12,16,0.75); border: 1px solid rgba(71,85,105,0.45); color: #f1f5f9; border-radius: 12px; font-size: 14px; line-height: 1.6; resize: vertical; min-height: 160px;">${sanitizedDescription}</textarea>
                    </div>

                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(160px,1fr)); gap: 10px; align-items: flex-end;">
                        <div style="display: flex; flex-direction: column; gap: 6px;">
                            <label style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: rgba(148,163,184,0.65);">Status</label>
                            <select id="edit-status" class="ticket-form-select">
                                <option value="open" ${item.status === 'open' ? 'selected' : ''}>Open</option>
                                <option value="in_progress" ${item.status === 'in_progress' ? 'selected' : ''}>In Progress</option>
                                <option value="done" ${item.status === 'done' ? 'selected' : ''}>Done</option>
                                <option value="failed" ${item.status === 'failed' ? 'selected' : ''}>Failed</option>
                                <option value="blocked" ${item.status === 'blocked' ? 'selected' : ''}>Blocked</option>
                            </select>
                        </div>
                        <div style="display: flex; flex-direction: column; gap: 6px;">
                            <label style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: rgba(148,163,184,0.65);">Priority</label>
                            <select id="edit-priority" class="ticket-form-select">
                                <option value="High" ${item.priority === 'High' ? 'selected' : ''}>High</option>
                                <option value="Medium" ${item.priority === 'Medium' ? 'selected' : ''}>Medium</option>
                                <option value="Low" ${item.priority === 'Low' ? 'selected' : ''}>Low</option>
                            </select>
                        </div>
                        <div style="display: flex; flex-direction: column; gap: 6px;">
                            <label style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: rgba(148,163,184,0.65);">Role</label>
                            <select id="edit-role" class="ticket-form-select">
                                <option value="agent" ${item.role === 'agent' ? 'selected' : ''}>Agent</option>
                                <option value="user" ${item.role === 'user' ? 'selected' : ''}>User</option>
                            </select>
                        </div>
                        <div style="display: flex; flex-direction: column; gap: 6px;">
                            <label style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: rgba(148,163,184,0.65);">Complexity</label>
                            <select id="edit-complexity" class="ticket-form-select">
                                <option value="simple" ${item.complexity === 'simple' ? 'selected' : ''}>Simple</option>
                                <option value="medium" ${item.complexity === 'medium' ? 'selected' : ''}>Medium</option>
                                <option value="complex" ${item.complexity === 'complex' ? 'selected' : ''}>Complex</option>
                            </select>
                        </div>
                    </div>

                    <label style="display: inline-flex; align-items: center; gap: 10px; padding: 14px; border-radius: 12px; background: rgba(15,23,42,0.4); border: 1px solid rgba(71,85,105,0.45); color: rgba(226,232,240,0.8); font-size: 13px;">
                        <input type="checkbox" id="edit-requires-worktree" ${item.requires_worktree ? 'checked' : ''}
                            style="width: 18px; height: 18px; border-radius: 4px; border: 1px solid rgba(71,85,105,0.6); background: rgba(12,12,16,0.75);">
                        Requires git worktree for code changes
                    </label>

                    <div style="display: flex; justify-content: flex-end; gap: 10px;">
                        <button type="button" id="cancel-edit-btn"
                            style="padding: 12px 20px; border-radius: 10px; border: 1px solid rgba(148,163,184,0.25); background: rgba(51,65,85,0.35); color: #e2e8f0; font-size: 14px; font-weight: 600; cursor: pointer;">
                            Cancel
                        </button>
                        <button type="submit" id="save-edit-btn"
                            style="padding: 12px 20px; border-radius: 10px; border: none; background: linear-gradient(135deg, #7c3aed, #a855f7); color: #f8fafc; font-size: 14px; font-weight: 600; cursor: pointer; box-shadow: 0 10px 26px rgba(124,58,237,0.28);">
                            Save Changes
                        </button>
                    </div>
                </form>
            `;

            overlay.appendChild(modal);
            document.body.appendChild(overlay);

            const cancelBtn = modal.querySelector('#cancel-edit-btn');
            const saveBtn = modal.querySelector('#save-edit-btn');
            const originalSaveLabel = saveBtn.innerHTML;
            const closeBtn = modal.querySelector('#close-edit-modal');

            const removeModal = () => overlay.remove();

            cancelBtn.addEventListener('click', removeModal);
            closeBtn.addEventListener('click', removeModal);
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    removeModal();
                }
            });

            // Handle form submission
            const form = modal.querySelector('#edit-checklist-form');
            form.addEventListener('submit', async (e) => {
                e.preventDefault();

                const updatedData = {
                    item_id: itemId,
                    name: document.getElementById('edit-name').value,
                    description: document.getElementById('edit-description').value,
                    status: document.getElementById('edit-status').value,
                    priority: document.getElementById('edit-priority').value,
                    role: document.getElementById('edit-role').value,
                    complexity: document.getElementById('edit-complexity').value,
                    requires_worktree: document.getElementById('edit-requires-worktree').checked
                };

                // Disable submit button and show loading state
                saveBtn.disabled = true;
                saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';

                try {
                    const getCsrfToken = () => {
                        return document.querySelector('[name=csrfmiddlewaretoken]')?.value
                            || document.cookie.split('; ').find(row => row.startsWith('csrftoken='))?.split('=')[1]
                            || '';
                    };

                    const response = await fetch(`/projects/${projectId}/api/checklist/update/`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'X-CSRFToken': getCsrfToken()
                        },
                        body: JSON.stringify(updatedData)
                    });

                    const result = await response.json();

                    if (result.success) {
                        if (window.showToast) {
                            window.showToast('Checklist item updated successfully', 'success');
                        }
                        overlay.remove();

                        // Reload checklist to show updated data
                        if (window.ArtifactsLoader && window.ArtifactsLoader.loadChecklist) {
                            window.ArtifactsLoader.loadChecklist(projectId);
                        }
                    } else {
                        throw new Error(result.error || 'Failed to update item');
                    }
                } catch (error) {
                    console.error('Error updating checklist item:', error);
                    if (window.showToast) {
                        window.showToast('Error updating item: ' + error.message, 'error');
                    } else {
                        alert('Error updating item: ' + error.message);
                    }
                    // Re-enable button
                    saveBtn.disabled = false;
                    saveBtn.innerHTML = originalSaveLabel;
                }
            });
        })
        .catch(error => {
            console.error('Error fetching checklist data:', error);
            alert('Error loading checklist data: ' + error.message);
        });
};

window.toggleChecklistStatus = function(itemId, currentStatus) {
    const projectId = window.getCurrentProjectId ? window.getCurrentProjectId() : window.ArtifactsLoader?.getCurrentProjectId();
    if (!projectId) {
        console.error('[ToggleChecklistStatus] No project ID available');
        alert('Unable to toggle status: No project ID found');
        return;
    }

    // Define status cycle: open -> in_progress -> done -> open
    const statusCycle = {
        'open': 'in_progress',
        'in_progress': 'done',
        'done': 'open',
        'failed': 'open',
        'blocked': 'open'
    };

    const newStatus = statusCycle[currentStatus] || 'in_progress';

    const getCsrfToken = () => {
        return document.querySelector('[name=csrfmiddlewaretoken]')?.value
            || document.cookie.split('; ').find(row => row.startsWith('csrftoken='))?.split('=')[1]
            || '';
    };

    // Update status via API
    fetch(`/projects/${projectId}/api/checklist/update/`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': getCsrfToken()
        },
        body: JSON.stringify({ item_id: itemId, status: newStatus })
    })
    .then(response => response.json())
    .then(result => {
        if (result.success) {
            if (window.showToast) {
                window.showToast(`Status updated to ${newStatus.replace('_', ' ')}`, 'success');
            }

            // Reload checklist to show updated data
            if (window.ArtifactsLoader && window.ArtifactsLoader.loadChecklist) {
                window.ArtifactsLoader.loadChecklist(projectId);
            }
        } else {
            throw new Error(result.error || 'Failed to update status');
        }
    })
    .catch(error => {
        console.error('Error toggling status:', error);
        if (window.showToast) {
            window.showToast('Error updating status: ' + error.message, 'error');
        } else {
            alert('Error updating status: ' + error.message);
        }
    });
};

// Internal project document dragging uses references, never uploads or sends a message.
(() => {
    const mime = 'application/x-lfg-document';
    const showDropStatus = (message, failed = false) => {
        let status = document.getElementById('document-drop-status');
        if (!status) { status = document.createElement('div'); status.id = 'document-drop-status';
            status.setAttribute('role','status');
            (document.getElementById('file-browser-list') || document.getElementById('artifacts-panel') || document.body).prepend(status);
        }
        status.textContent = message; status.style.cssText = 'padding:10px;color:' + (failed ? 'var(--danger-color,#dc2626)' : 'var(--text-primary,inherit)');
    };

    let dragged = null;
    const clear = () => {
        dragged = null;
        const targets = document.getElementById('doc-epic-drop-targets');
        if (targets) targets.hidden = true;
        document.querySelectorAll('.lfg-file-drop-hover').forEach(el => el.classList.remove('lfg-file-drop-hover'));
    };
    document.addEventListener('dragstart', event => {
        const row = event.target.closest('[data-file-id][draggable="true"]');
        if (!row) return;
        dragged = {id:row.dataset.fileId,name:row.dataset.fileName,type:row.dataset.fileType};
        event.dataTransfer.setData(mime, JSON.stringify(dragged));
        event.dataTransfer.setData('text/plain', dragged.name);
        event.dataTransfer.effectAllowed = 'copy';
        const targets = document.getElementById('doc-epic-drop-targets');
        requestAnimationFrame(() => { if (targets && dragged) targets.hidden = false; });
    });
    const targetOf = event => event.target.closest('[data-epic-drop]:not([data-epic-drop=""]), #chat-input, .chat-input-container');
    document.addEventListener('dragover', event => {
        if (!event.dataTransfer.types.includes(mime)) return;
        const target = targetOf(event); if (!target) return;
        event.preventDefault(); event.dataTransfer.dropEffect = 'copy';
        target.classList.add('lfg-file-drop-hover');
    });
    document.addEventListener('dragleave', event => event.target.classList?.remove('lfg-file-drop-hover'));
    document.addEventListener('dragend', clear);
    document.addEventListener('drop', async event => {
        if (!event.dataTransfer.types.includes(mime)) return;
        const target = targetOf(event); if (!target) return;
        event.preventDefault(); event.stopPropagation();
        let file;
        try { file = JSON.parse(event.dataTransfer.getData(mime)); } catch { clear(); return; }
        clear();
        if (!file?.id || !file?.name) return;
        if (target.id === 'chat-input' || target.classList.contains('chat-input-container')) {
            document.dispatchEvent(new CustomEvent('lfg-file-chat-drop', {detail:file})); return;
        }
        try {
            const response = await fetch(`/api/epics/${encodeURIComponent(target.dataset.epicDrop)}/docs`, {
                method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({fileIds:[file.id]})
            });
            const result = await response.json();
            if (!response.ok || !result.linked) throw new Error(result.error || 'Could not link this document to the epic.');
            const refresh = document.getElementById('refresh-filebrowser');
            if (refresh) refresh.click();
            document.dispatchEvent(new CustomEvent('lfg-document-linked'));
            showDropStatus(`“${file.name}” linked to the epic.`);
        } catch (error) { showDropStatus(error.message || 'Could not link document.', true); }
    });
    const style = document.createElement('style');
    style.textContent = '.lfg-file-drop-hover{outline:2px solid #8b5cf6!important;outline-offset:-2px;background:rgba(139,92,246,.08)!important}#doc-epic-drop-targets:not([hidden]){position:fixed;right:24px;bottom:24px;z-index:10000;max-width:min(520px,90vw);max-height:35vh;overflow:auto;background:var(--background-surface,#fff);border:1px solid var(--border-color,#ddd);border-radius:12px;box-shadow:0 8px 24px #0002;display:flex;flex-wrap:wrap;gap:8px;padding:12px}#doc-epic-drop-targets button{padding:8px 12px;border:1px dashed #8b5cf6;border-radius:8px;color:inherit;background:transparent}';
    document.head.appendChild(style);
})();
