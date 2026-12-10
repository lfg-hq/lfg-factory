document.addEventListener('DOMContentLoaded', () => {
    // Initialize file streaming debug globals
    window.FILE_STREAM_DEBUG = true;
    window.FILE_STREAM_CHUNKS = [];
    window.FILE_STREAM_CONTENT = '';
    
    // Check if the artifacts panel is in the DOM
    const artifactsPanel = document.getElementById('artifacts-panel');
    if (artifactsPanel) {
    } else {
        console.error('❌ Artifacts panel NOT found in DOM! This will cause issues with notifications.');
    }
    
    // Check if the ArtifactsPanel API is available
    if (window.ArtifactsPanel && typeof window.ArtifactsPanel.toggle === 'function') {
    } else {
        // We'll check again after a delay to see if it's a timing issue
        setTimeout(() => {
            if (window.ArtifactsPanel && typeof window.ArtifactsPanel.toggle === 'function') {
                console.log('✅ ArtifactsPanel API is now available (after delay)');
            } else {
                console.error('❌ ArtifactsPanel API is still NOT available after delay. Check script loading order.');
            }
        }, 1000);
    }
    
    const chatForm = document.getElementById('chat-form');
    const chatInput = document.getElementById('chat-input');
    const chatMessages = document.getElementById('chat-messages');
    const messageContainer = document.querySelector('.message-container') || createMessageContainer();
    const conversationList = document.getElementById('conversation-list');
    const newChatBtn = document.getElementById('new-chat-btn');
    const backBtn = document.getElementById('back-btn');
    const sidebar = document.getElementById('sidebar');
    const appContainer = document.querySelector('.app-container');
    const sidebarOverlay = document.getElementById('sidebar-overlay');
    
    let currentConversationId = null;
    let currentProvider = 'openai';
    let currentProjectId = null;
    // Make currentProjectId and currentConversationId globally accessible for ArtifactsLoader
    window.currentProjectId = null;
    window.currentConversationId = null;
    let socket = null;
    let isSocketConnected = false;
    let messageQueue = [];
    let isStreaming = false; // Track whether we're currently streaming a response
    let voiceReplyText = ''; // Complete spoken reply across tool-separated text bubbles.
    let currentStreamingEl = null; // The .message.assistant element for the CURRENT response
    let messageContentSequence = 0;
    let stopRequested = false; // Track if user has already requested to stop generation
    
    // Chunk reassembly tracking
    let chunkBuffers = {};  // Store partial chunks by sequence number
    let expectedSequence = 0;  // Track expected sequence number
    
    // Get or create the send button
    const sendBtn = document.getElementById('send-btn') || createSendButton();
    let stopBtn = null; // Will be created when needed

    // Button state machine to prevent race conditions
    const ButtonState = {
        SEND: 'send',
        STOP: 'stop',
        TRANSITIONING: 'transitioning'
    };
    let currentButtonState = ButtonState.SEND;
    let buttonTransitionTimeout = null;
    
    // Extract project ID from path if in format /chat/project/{id}/
    function extractProjectIdFromPath() {
        const pathParts = window.location.pathname.split('/').filter(part => part);
        if (pathParts.length >= 3 && pathParts[0] === 'chat' && pathParts[1] === 'project') {
            return pathParts[2];
        }
        return null;
    }
    
    // Read server-injected data from DOM data attributes (avoids Hono html escaping issues)
    const serverDataEl = document.getElementById('server-data');
    const CURRENT_USER_ID = serverDataEl?.dataset.userId || '';

    // Check for conversation ID: URL query param > URL path > data attribute
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('conversation_id')) {
        currentConversationId = urlParams.get('conversation_id');
    } else {
        // Extract from URL path: /chat/project/:projectId/conversation/:conversationId
        const pathSegments = window.location.pathname.split('/').filter(Boolean);
        const convIdx = pathSegments.indexOf('conversation');
        if (convIdx !== -1 && pathSegments[convIdx + 1]) {
            currentConversationId = pathSegments[convIdx + 1];
        } else if (serverDataEl?.dataset.conversationId) {
            currentConversationId = serverDataEl.dataset.conversationId;
        }
    }
    // Sync to global for ArtifactsLoader
    window.currentConversationId = currentConversationId;

    // Track whether messages have been loaded to prevent duplicate loading
    let conversationLoadedViaRest = false;
    let conversationLoadVersion = 0;
    // Assigned once the input is set up (below). Declared here because opening a chat
    // from its URL calls loadConversation() first, which cancels any dictation.
    let dictation = null;

    // Extract project ID from path
    const pathProjectId = extractProjectIdFromPath();

    if (!pathProjectId && !window.__AGENT_MODE__) {
        throw new Error('No project ID found in path. Expected format: /chat/project/{id}/');
    }

    currentProjectId = pathProjectId || null;
    window.currentProjectId = currentProjectId;
    console.log('Extracted project ID from path:', currentProjectId);
    
    // Store requirements for later use
    let pendingRequirements = null;
    const requirements = urlParams.get('requirements');
    console.log('URL requirements parameter:', requirements);
    if (requirements) {
        pendingRequirements = decodeURIComponent(requirements);
        console.log('Decoded requirements:', pendingRequirements);
        // Set the requirements in the chat input immediately so user can see it
        if (chatInput) {
            chatInput.value = pendingRequirements;
            console.log('Set chat input value to:', chatInput.value);
        } else {
            console.error('Chat input element not found!');
            // Try again after a short delay
            setTimeout(() => {
                const delayedChatInput = document.getElementById('chat-input');
                if (delayedChatInput) {
                    delayedChatInput.value = pendingRequirements;
                    console.log('Set chat input value after delay to:', delayedChatInput.value);
                }
            }, 100);
        }
        
        // Remove requirements from URL to avoid resubmitting on refresh
        const url = new URL(window.location);
        url.searchParams.delete('requirements');
        window.history.replaceState({}, '', url);
    }
    
    // Also set up a global variable that can be accessed from console for debugging
    window.debugPendingRequirements = pendingRequirements;
    
    // Initialize WebSocket connection
    connectWebSocket();
    
    // Load agent settings and initialize turbo mode
    loadAgentSettings();

    function isInstantModeEnabled() {
        return document.getElementById('turbo-mode-toggle')?.checked || false;
    }

    function updateArtifactsForInstantMode(isInstantMode) {
        const appTab = document.getElementById('apps');

        if (appTab) {
            const restartBtn = appTab.querySelector('#app-restart-server-btn');
            const showConsoleBtn = appTab.querySelector('#show-console-btn');
            const consolePanel = appTab.querySelector('#console-panel');
            if (restartBtn) restartBtn.style.display = isInstantMode ? 'none' : '';
            if (showConsoleBtn) showConsoleBtn.style.display = isInstantMode ? 'none' : '';
            if (consolePanel && isInstantMode) consolePanel.style.display = 'none';
        }
    }

    // Test backend notification sending
    window.testBackendNotification = function() {
        if (socket && socket.readyState === WebSocket.OPEN) {
            console.log('%c SENDING TEST NOTIFICATION REQUEST ', 'background: #00ff00; color: #000; font-weight: bold; padding: 5px;');
            socket.send(JSON.stringify({
                type: 'test_notification'
            }));
            console.log('Test notification request sent. Check console for WebSocket messages...');
        } else {
            console.error('WebSocket not connected');
        }
    };

    // Test function for execute_command
    window.testExecuteCommand = function() {
        if (socket && socket.readyState === WebSocket.OPEN) {
            console.log('%c SENDING TEST EXECUTE_COMMAND REQUEST ', 'background: #ffa500; color: #000; font-weight: bold; padding: 5px;');
            socket.send(JSON.stringify({
                type: 'test_execute_command'
            }));
            console.log('Test execute_command request sent. Check console for WebSocket messages...');
        } else {
            console.error('WebSocket not connected');
        }
    };
    
    // Add manual animation trigger for testing
    // window.triggerToolAnimation = function(toolName = 'extract_features') {
    //     console.log('Manually triggering tool animation for:', toolName);
        
    //     // 1. Show tool execution indicator
    //     const indicator = window.showToolExecutionIndicator(toolName);
    //     console.log('Tool execution indicator created:', indicator);
        
    //     // 2. Show function call indicator
    //     const funcIndicator = showFunctionCallIndicator(toolName);
    //     console.log('Function call indicator created:', funcIndicator);
        
    //     // 3. Add separator
    //     const separator = document.createElement('div');
    //     separator.className = 'function-call-separator';
    //     separator.innerHTML = `<div class="separator-line"></div>
    //                           <div class="separator-text">Manually triggered: ${toolName}</div>
    //                           <div class="separator-line"></div>`;
    //     messageContainer.appendChild(separator);
        
    //     // 4. Show progress for supported functions
    //     if (['extract_features', 'extract_personas'].includes(toolName)) {
    //         handleToolProgress({
    //             tool_name: toolName,
    //             message: `Starting ${toolName.replace('_', ' ')}...`,
    //             progress_percentage: 0
    //         });
            
    //         // Simulate progress
    //         setTimeout(() => {
    //             handleToolProgress({
    //                 tool_name: toolName,
    //                 message: `Processing...`,
    //                 progress_percentage: 50
    //             });
    //         }, 1000);
            
    //         setTimeout(() => {
    //             handleToolProgress({
    //                 tool_name: toolName,
    //                 message: `Completing...`,
    //                 progress_percentage: 100
    //             });
    //         }, 2000);
    //     }
        
    //     return true;
    // };
    
    // Variables for @ mention functionality
    let mentionDropdown = null;
    let mentionStartIndex = -1;
    let selectedMentionIndex = 0;
    let mentionFiles = [];
    let mentionMode = 'file';   // 'file' | 'ticket' | 'menu'
    let mentionTickets = [];
    let mentionMenuItems = [];  // top-level @ menu (Files / Ticket / Preview)
    // The active item list for the current mode (keyboard nav + selection).
    function activeMentionList() {
        return mentionMode === 'ticket' ? mentionTickets
            : mentionMode === 'menu' ? mentionMenuItems
            : mentionFiles;
    }
    function selectActiveMention(item) {
        if (item && item.kind === 'file') return selectMentionFile(item.file);
        if (mentionMode === 'ticket') return selectMentionTicket(item);
        if (mentionMode === 'menu') return selectMentionMenu(item);
        return selectMentionFile(item);
    }

    // Auto-resize the text area based on content
    chatInput.addEventListener('input', function(e) {
        this.style.height = 'auto';
        this.style.height = (this.scrollHeight) + 'px';
        
        // "[@Name](file:id)" text (pasted or inserted) becomes a chip.
        absorbFileReferences();

        // Check for @file mentions
        const cursorPosition = this.selectionStart;
        const textBeforeCursor = this.value.substring(0, cursorPosition);
        
        // @-mention detection. Order matters: complete triggers (@ticket/@file)
        // win over the bare-@ menu (whose partial could be a prefix of them).
        const atTicketMatch = textBeforeCursor.match(/@ticket(\S*)$/i);
        const atFileMatch = textBeforeCursor.match(/@file(\S*)$/i);
        // Bare "@" plus anything typed after it → one panel that searches documents
        // inline and offers Ticket / Preview commands.
        const atMenuMatch = textBeforeCursor.match(/(^|\s)@([^\s@]{0,40})$/);
        const menuPartialOk = !!atMenuMatch;

        if (atTicketMatch) {
            mentionMode = 'ticket';
            mentionStartIndex = textBeforeCursor.length - atTicketMatch[0].length;
            showTicketDropdown(atTicketMatch[1]);
        } else if (atFileMatch) {
            mentionMode = 'file';
            mentionStartIndex = textBeforeCursor.length - atFileMatch[0].length;
            showMentionDropdown(atFileMatch[1]);
        } else if (menuPartialOk) {
            mentionMode = 'menu';
            mentionStartIndex = textBeforeCursor.length - ('@' + (atMenuMatch[2] || '')).length;
            showAtMenu(atMenuMatch[2] || '');
        } else {
            hideMentionDropdown();
        }
    });
    
    // Handle Enter key press in the textarea
    chatInput.addEventListener('keydown', function(e) {
        // Handle navigation in mention dropdown
        if (mentionDropdown && mentionDropdown.style.display !== 'none') {
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                selectedMentionIndex = Math.min(selectedMentionIndex + 1, activeMentionList().length - 1);
                updateMentionSelection();
                return;
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                selectedMentionIndex = Math.max(selectedMentionIndex - 1, 0);
                updateMentionSelection();
                return;
            } else if (e.key === 'Enter' || e.key === 'Tab') {
                var _list = activeMentionList();
                if (_list.length > 0) {
                    e.preventDefault();
                    selectActiveMention(_list[selectedMentionIndex]);
                    return;
                }
                // Nothing to pick (e.g. "ping @john"): close and let Enter send.
                hideMentionDropdown();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                hideMentionDropdown();
                return;
            }
        }
        
        // Check if Enter was pressed without Shift key (Shift+Enter allows for new lines)
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault(); // Prevent the default behavior (new line)
            const message = this.value.trim();
            if (message || window.attachedFile || window.hasMentionChips()) {
                sendMessage(message);
                this.value = '';
                this.style.height = 'auto';
                
                // Clear file attachment if exists
                const fileAttachmentIndicator = document.querySelector('.input-file-attachment');
                if (fileAttachmentIndicator) {
                    fileAttachmentIndicator.remove();
                }
            }
        }
    });
    
    // Load conversation history on page load
    loadConversations();
    
    // If we have a conversation ID, load that conversation's messages
    if (currentConversationId) {
        console.log('[init] loading conversation:', currentConversationId);
        // Run after the rest of this setup: loadConversation() uses constants declared
        // further down (HISTORY_PAGE, dictation, …), which do not exist yet at this line.
        const initialConversationId = currentConversationId;
        setTimeout(() => loadConversation(initialConversationId), 0);
    }
    
    // New chat button click handler
    newChatBtn?.addEventListener('click', (e) => {
        e.preventDefault();  // Prevent <a href="#"> from firing

        ++conversationLoadVersion;
        // Reset conversation ID but keep project ID
        currentConversationId = null;
        window.currentConversationId = null;  // Sync to global
        window.dispatchEvent(new Event('chat-conversation-changed'));
        conversationLoadedViaRest = false;

        // Project ID should always be available from path
        const pathProjectId = extractProjectIdFromPath();
        if (!pathProjectId) {
            console.error('No project ID found in path during new chat creation');
        }

        // Clear chat messages and show welcome message
        clearChatMessages();

        // Add welcome message
        const welcomeMessage = document.createElement('div');
        welcomeMessage.className = 'welcome-message';
        welcomeMessage.innerHTML = '<h2>LFG 🚀🚀</h2><p>Start a conversation with the AI assistant below.</p>';
        messageContainer.appendChild(welcomeMessage);

        // Close existing WebSocket so the server-side consumer resets self.conversation
        if (socket) {
            socket.close();
            socket = null;
        }

        // Reconnect WebSocket to ensure clean session (no conversation on server)
        connectWebSocket();

        // Update URL to remove conversation_id param
        const url = new URL(window.location);
        url.searchParams.delete('conversation_id');
        window.history.pushState({}, '', url);

        // Remove active class from all conversations in sidebar
        document.querySelectorAll('.conversation-item').forEach(item => {
            item.classList.remove('active');
        });

        // Focus on input for immediate typing
        chatInput.focus();

        console.log('New chat session started with project ID:', currentProjectId);
    });
    
    // Submit message when form is submitted
    chatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const message = chatInput.value.trim();
        if (message || window.attachedFile || window.hasMentionChips()) {
            sendMessage(message);
            chatInput.value = '';
            chatInput.style.height = 'auto';
            
            // Clear file attachment if exists
            const fileAttachmentIndicator = document.querySelector('.input-file-attachment');
            if (fileAttachmentIndicator) {
                fileAttachmentIndicator.remove();
            }
        }
    });

    // Set up provider selection
    const providerOptions = document.querySelectorAll('input[name="ai-provider"]');
    providerOptions.forEach(option => {
        option.addEventListener('change', function() {
            if (this.checked) {
                currentProvider = this.value;
                console.log(`Switched to ${currentProvider} provider`);
            }
        });
    });
    
    // Back button click handler
    if (backBtn) {
        backBtn.addEventListener('click', () => {
            window.location.href = '/projects/';
        });
    }
    
    // Function to synchronize streaming state with server
    function syncStreamingState() {
        if (socket && socket.readyState === WebSocket.OPEN) {
            // Request current streaming state from server
            const syncMessage = {
                type: 'sync_state',
                conversation_id: currentConversationId
            };
            socket.send(JSON.stringify(syncMessage));
            console.log('Sent sync state request');
        }
    }
    
    // Window event listeners for WebSocket
    window.addEventListener('beforeunload', () => {
        if (socket && socket.readyState === WebSocket.OPEN) {
            socket.close();
        }
    });
    
    // File upload functionality
    const fileUploadBtn = document.getElementById('file-upload-btn');
    const fileUploadInput = document.getElementById('file-upload-input');
    
    if (fileUploadBtn && fileUploadInput) {
        fileUploadBtn.addEventListener('click', () => {
            fileUploadInput.click();
        });
        
        // ── Multi-file attachments (up to MAX_ATTACHMENTS) ──
        // window.attachedFiles is the source of truth (an array of entries, each with
        // its own chip + in-flight upload promise). window.attachedFile is kept as a
        // synced alias to attachedFiles[0] so the older single-file code paths (submit/
        // enter guards) keep working unchanged.
        window.MAX_ATTACHMENTS = window.MAX_ATTACHMENTS || 4;
        window.attachedFiles = window.attachedFiles || [];
        window.syncPrimaryAttachedFile = function () {
            window.attachedFile = window.attachedFiles[0] || null;
        };

        // Keep uploads inside the composer so their height reserves real space.
        function getAttachmentChipsContainer() {
            const inputBox = document.getElementById('chat-input-box');
            let c = document.querySelector('.input-file-attachments');
            if (!c && inputBox) {
                c = document.createElement('div');
                c.className = 'input-file-attachments';
                c.setAttribute('role', 'group');
                c.setAttribute('aria-label', 'Attached files');
                inputBox.prepend(c);
            }
            return c;
        }
        function removeAttachmentChipsContainerIfEmpty() {
            const c = document.querySelector('.input-file-attachments');
            if (c && !c.children.length) c.remove();
        }

        // Attach ONE file: render its chip, upload it, track it in window.attachedFiles.
        window.attachFileToComposer = function attachFileToComposer(file) {
            if (!file) return;
            if (window.attachedFiles.length >= window.MAX_ATTACHMENTS) {
                alert('You can attach up to ' + window.MAX_ATTACHMENTS + ' files.');
                return;
            }
            console.log('User selected file:', file.name, 'type:', file.type, 'size:', file.size);

            const container = getAttachmentChipsContainer();
            const chip = document.createElement('div');
            chip.className = 'input-file-attachment uploading';
            if (container) container.appendChild(chip);

            const entry = { file: file, name: file.name, type: file.type, size: file.size, id: null, uploading: true, chip: chip };
            window.attachedFiles.push(entry);
            window.syncPrimaryAttachedFile();

            // Keep one local thumbnail across upload state changes; never inject filenames as HTML.
            const thumbnail = /^image\/(png|jpeg|webp|gif|avif)$/.test(file.type) ? document.createElement('img') : null;
            let previewUrl = thumbnail ? URL.createObjectURL(file) : null;
            entry.releasePreview = () => {
                if (previewUrl) URL.revokeObjectURL(previewUrl);
                previewUrl = null;
            };
            if (thumbnail) {
                thumbnail.alt = '';
                thumbnail.src = previewUrl;
                thumbnail.onload = entry.releasePreview;
                thumbnail.onerror = () => { entry.releasePreview(); thumbnail.hidden = true; };
            }
            const removeEntry = () => {
                entry.releasePreview();
                const i = window.attachedFiles.indexOf(entry);
                if (i >= 0) window.attachedFiles.splice(i, 1);
                chip.remove();
                window.syncPrimaryAttachedFile();
                removeAttachmentChipsContainerIfEmpty();
                if (!window.attachedFiles.some((f) => f.uploading)) {
                    const sendBtn = document.querySelector('.send-message-btn, .send-button, [type="submit"]');
                    if (sendBtn) sendBtn.disabled = false;
                }
            };
            const renderChip = (stateCls, iconCls, label) => {
                chip.className = 'input-file-attachment ' + stateCls;
                const icon = document.createElement('i');
                icon.className = iconCls;
                icon.setAttribute('aria-hidden', 'true');
                const name = document.createElement('span');
                name.textContent = file.name;
                name.title = label;
                chip.setAttribute('aria-label', label);
                chip.setAttribute('aria-busy', String(stateCls === 'uploading'));
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'remove-file-btn';
                btn.title = 'Remove ' + file.name;
                btn.setAttribute('aria-label', btn.title);
                btn.textContent = '×';
                btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); removeEntry(); });
                chip.replaceChildren(stateCls === 'uploaded' && thumbnail && !thumbnail.hidden ? thumbnail : icon, name, btn);
            };
            renderChip('uploading', 'fas fa-sync fa-spin', 'Uploading ' + file.name + '…');

            const uploadFile = async () => {
                try {
                    let conversationId = currentConversationId;
                    if (!conversationId) {
                        const urlParams = new URLSearchParams(window.location.search);
                        if (urlParams.has('conversation_id')) {
                            conversationId = urlParams.get('conversation_id');
                            currentConversationId = conversationId;
                        }
                    }
                    // Create a conversation first if none exists yet.
                    if (!conversationId) {
                        const csrfToken = getCsrfToken();
                        const createResponse = await fetch('/api/conversations/', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken, 'X-Requested-With': 'XMLHttpRequest' },
                            body: JSON.stringify({ project_id: currentProjectId || null })
                        });
                        if (!createResponse.ok) throw new Error('Failed to create conversation');
                        const conversationData = await createResponse.json();
                        conversationId = conversationData.id;
                        currentConversationId = conversationId;
                        const url = new URL(window.location);
                        url.searchParams.set('conversation_id', conversationId);
                        window.history.pushState({}, '', url);
                    }
                    const fileResponse = await uploadFileToServer(file, conversationId);
                    entry.id = fileResponse.id;
                    renderChip('uploaded', 'fas fa-check-circle', file.name);
                } catch (error) {
                    console.error('File upload error:', error);
                    renderChip('error', 'fas fa-exclamation-circle', 'Error: ' + file.name);
                }
            };

            entry.uploadPromise = uploadFile().finally(() => {
                entry.uploading = false;
                // Re-enable send once ALL uploads settle.
                if (!window.attachedFiles.some((f) => f.uploading)) {
                    const sendBtn = document.querySelector('.send-message-btn, .send-button, [type="submit"]');
                    if (sendBtn) sendBtn.disabled = false;
                }
            });

            // Disable send while any upload is in flight so a fast user can't fire before
            // the file lands.
            const sendBtnNow = document.querySelector('.send-message-btn, .send-button, [type="submit"]');
            if (sendBtnNow) sendBtnNow.disabled = true;
        };

        fileUploadInput.addEventListener('change', (e) => {
            const picked = Array.from(e.target.files || []);
            const slots = window.MAX_ATTACHMENTS - window.attachedFiles.length;
            if (slots <= 0) {
                alert('You can attach up to ' + window.MAX_ATTACHMENTS + ' files.');
                fileUploadInput.value = '';
                return;
            }
            picked.slice(0, slots).forEach((f) => window.attachFileToComposer(f));
            if (picked.length > slots) {
                alert('Only ' + slots + ' more file(s) could be added (max ' + window.MAX_ATTACHMENTS + ').');
            }
            // Clear the input so selecting the same file again still fires `change`.
            fileUploadInput.value = '';
            chatInput.focus();
        });

        // ── Drag & drop upload ──
        // Dropping a file anywhere in the chat area routes it through the SAME
        // flow as the paperclip: set it into the file input and fire `change`.
        const dropZone = document.querySelector('.chat-container') || document.getElementById('chat-messages');
        if (dropZone) {
            let dragDepth = 0;
            const showOverlay = (on) => {
                let ov = document.getElementById('chat-drop-overlay');
                if (on) {
                    if (!ov) {
                        ov = document.createElement('div');
                        ov.id = 'chat-drop-overlay';
                        ov.textContent = 'Drop file to upload';
                        ov.style.cssText = 'position:absolute;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:rgba(124,58,237,.10);border:2px dashed #7c3aed;border-radius:12px;color:#7c3aed;font-size:16px;font-weight:600;pointer-events:none;';
                        const host = getComputedStyle(dropZone).position === 'static' ? (dropZone.style.position = 'relative', dropZone) : dropZone;
                        host.appendChild(ov);
                    }
                } else if (ov) { ov.remove(); }
            };
            dropZone.addEventListener('dragenter', (e) => { e.preventDefault(); if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) { dragDepth++; showOverlay(true); } });
            dropZone.addEventListener('dragover', (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
            dropZone.addEventListener('dragleave', (e) => { e.preventDefault(); dragDepth = Math.max(0, dragDepth - 1); if (dragDepth === 0) showOverlay(false); });
            dropZone.addEventListener('drop', (e) => {
                if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
                e.preventDefault();
                dragDepth = 0; showOverlay(false);
                // Route ALL dropped files through the same multi-attach flow (up to the max).
                try {
                    Array.from(e.dataTransfer.files).forEach((f) => window.attachFileToComposer && window.attachFileToComposer(f));
                } catch (err) {
                    console.error('drop upload failed:', err);
                }
            });
        }
    }

    // Stop inserts a draft; the explicit recording Send button finalizes then submits.
    dictation = window.createDictation?.({
        onSend: () => chatForm.requestSubmit(),
        button: document.getElementById('record-audio-btn'), input: chatInput,
        wrapper: document.querySelector('#chat-form .input-wrapper'),
        getScope: () => `${currentProjectId}:${conversationLoadVersion}`,
        getContext: () => {
            const project = document.getElementById('project-name-display')?.textContent?.trim() || '';
            const keywords = [project, ...Object.values(window.mentionedTickets || {}).map(t => t.key || t.title || ''),
                ...Object.values(window.mentionedFiles || {}).map(f => f.name || '')]
                .map(v => String(v).replace(/[<>\r\n]/g,' ').trim().slice(0,80)).filter(Boolean).slice(0,30);
            return {projectId:currentProjectId, prompt:project ? `A user dictating a message about the project ${project.slice(0,160)}.` : 'A user dictating a message about software development.', keywords};
        }
    });

    // Connection management variables
    let reconnectAttempts = 0;
    const maxReconnectAttempts = 5;
    const reconnectDelay = 3000;
    let heartbeatInterval = null;
    let lastHeartbeatResponse = Date.now();
    let connectionMonitorInterval = null;
    
    // Function to connect WebSocket and receive messages
    function connectWebSocket() {
        // Check if already connected
        if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
            console.log('WebSocket already connected or connecting');
            return;
        }
        
        // Determine if we're on HTTPS or HTTP
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws/chat/`;

        console.log('Current Project ID:', currentProjectId);
        console.log('URL path:', window.location.pathname);
        console.log('URL params:', window.location.search);
        
        // Add conversation ID and project ID as query parameters if available
        let wsUrlWithParams = wsUrl;
        const urlParams = [];
        
        if (currentConversationId) {
            urlParams.push(`conversation_id=${currentConversationId}`);
        }
        
        if (currentProjectId) {
            urlParams.push(`project_id=${currentProjectId}`);
            console.log('Adding project_id to WebSocket URL:', currentProjectId);
        } else {
            console.warn('No project_id available for WebSocket connection!');
            // Try once more to get project ID from path as a fallback
            const pathProjectId = extractProjectIdFromPath();
            if (pathProjectId) {
                currentProjectId = pathProjectId;
                window.currentProjectId = currentProjectId;
                urlParams.push(`project_id=${currentProjectId}`);
                console.log('Found and added project_id from path:', currentProjectId);
            }
        }
        
        if (urlParams.length > 0) {
            wsUrlWithParams = `${wsUrl}?${urlParams.join('&')}`;
        }
        
        console.log('Connecting to WebSocket:', wsUrlWithParams);
        
        // Close existing socket if it exists
        if (socket) {
            socket.close();
        }
        
        socket = new WebSocket(wsUrlWithParams);
        
        socket.onopen = function(e) {
            if (e.target !== socket) return;
            console.log('WebSocket connection established');
            isSocketConnected = true;
            reconnectAttempts = 0;  // Reset reconnect attempts
            
            // Show connected status
            showConnectionStatus('connected');
            
            // Start heartbeat monitoring
            startHeartbeat();
            startConnectionMonitor();
            
            // Synchronize state with server
            syncStreamingState();
            
            // Check if we have pending requirements to send
            console.log('Checking pending requirements:', pendingRequirements);
            console.log('Current chat input value:', chatInput ? chatInput.value : 'chatInput not found');
            if (pendingRequirements) {
                setTimeout(() => {
                    console.log('About to send pending requirements:', pendingRequirements);
                    if (typeof sendMessage === 'function') {
                        sendMessage(pendingRequirements);
                        if (chatInput) {
                            chatInput.value = '';
                            chatInput.style.height = 'auto';
                        }
                        pendingRequirements = null; // Clear to avoid re-sending
                    } else {
                        console.error('sendMessage function not available!');
                    }
                }, 500);
            }
            
            // Send any queued messages
            while (messageQueue.length > 0) {
                const queuedMessage = messageQueue.shift();
                socket.send(JSON.stringify(queuedMessage));
            }
            
            // Load any saved draft
            loadDraftMessage();
        };
        
        socket.onmessage = function(event) {
            if (event.target && event.target !== socket) return;
            const data = JSON.parse(event.data);
            if (data.type === 'conversation_created' && data.conversationId) {
                currentConversationId = data.conversationId;
                window.currentConversationId = currentConversationId;
                window.dispatchEvent(new Event('chat-conversation-changed'));
                // Show the new chat in the sidebar now, not when the agent's turn ends.
                loadConversations();
                return;
            }
            if (data.type === 'conversation_title' && data.conversationId && data.title) {
                // The name written from the conversation replaces the first words.
                const row = document.querySelector('.conversation-item[data-id="' + CSS.escape(data.conversationId) + '"]');
                const label = row && row.querySelector('.conversation-title');
                if (label) { label.textContent = data.title; label.title = data.title; row.setAttribute('aria-label', data.title); }
                return;
            }
            if (data.type === 'message_rejected') {
                restoreUnsentMessage(data.message, data.files || []);
                alert(data.reason);
                return;
            }
            if (data.type === 'chat_queue') {
                renderChatQueue(data.items || []);
                return;
            }
            if (data.type === 'message_started') {
                currentStreamingEl = null;
                stopRequested = false;
                if (data.render_on_start) {
                    const userMessage = addMessageToChat('user',data.message,data.files?.length ? data.files : null);
                    // Sending creates a provisional activity trail before the server
                    // acknowledges the user bubble. Keep that trail after its prompt.
                    if (userMessage && activeTrail?.isConnected && activeTrail.parentNode === userMessage.parentNode) {
                        userMessage.parentNode.insertBefore(userMessage, activeTrail);
                    }
                }
                showStopButton();
                return;
            }
            if (data.type === 'background_resume') {
                resetStreamingState();
                currentStreamingEl = null;
                activeTrail = null;
                const loaded = conversationLoadedViaRest;
                conversationLoadedViaRest = false;
                socket.onmessage({data: JSON.stringify({type:'chat_history', messages:data.messages})});
                conversationLoadedViaRest = loaded;
                // Older history stays one scroll away, as after a normal load.
                if (data.has_more && data.messages?.[0]?.id) installHistoryLoader(currentConversationId, data.messages[0].id, conversationLoadVersion);
                data.events.forEach(item => socket.onmessage({data: JSON.stringify(item)}));
                return;
            }
            if (data.type === "notification") {
                window.dispatchEvent(new CustomEvent("build-notification", { detail: data.notification }));
                return;
            }

            // ANY message from the server proves the socket is alive — not just a
            // heartbeat. The monitor below force-closes a socket that looks dead, and
            // force-closing it ABORTS whatever the agent is doing. Tying that judgement
            // to one message type meant a turn streaming tool output for two minutes
            // could still be declared dead and killed mid-work.
            lastHeartbeatResponse = Date.now();

            // Handle heartbeat
            if (data.type === 'local_agent_usage') {
                window.dispatchEvent(new CustomEvent('lfg-local-usage', { detail: data.usage }));
                return;
            }
            if (data.type === 'heartbeat') {
                lastHeartbeatResponse = Date.now();
                // Send acknowledgment
                if (socket.readyState === WebSocket.OPEN) {
                    socket.send(JSON.stringify({ type: 'heartbeat_ack' }));
                }
                return;
            }

            // Live dev-preview status + step log → Preview tab
            if (data.type === 'preview_status') {
                if (window.PreviewTab && window.PreviewTab.onStatus) window.PreviewTab.onStatus(data);
                return;
            }
            if (data.type === 'preview_log') {
                if (window.PreviewTab && window.PreviewTab.onLog) window.PreviewTab.onLog(data);
                return;
            }
            if (data.type === 'preview_steps') {
                if (window.PreviewTab && window.PreviewTab.onSteps) window.PreviewTab.onSteps(data);
                return;
            }
            if (data.type === 'preview_profile') {
                if (window.PreviewTab && window.PreviewTab.onProfile) window.PreviewTab.onProfile(data);
                return;
            }
            if (data.type === 'preview_services') {
                if (window.PreviewTab && window.PreviewTab.onServices) window.PreviewTab.onServices(data);
                return;
            }
            // A coding agent on the person's computer signed out or back in.
            if (data.type === 'runner_agents') { window.ComputerSignIn?.onAgents(data); return; }
            // "Chat with ticket" live updates (native left panel).
            if (data.type === 'ticket_log' || data.type === 'ticket_log_output' || data.type === 'ticket_status' || data.type === 'ticket_chat_state' || data.type === 'tasks_updated') {
                if (window.TicketAgentChat && window.TicketAgentChat.onWs) window.TicketAgentChat.onWs(data);
                // A build state change → refresh the Task List so its row indicator updates
                // live (spinner on/off), even when the ticket panel is closed.
                if ((data.type === 'ticket_status' || data.type === 'ticket_chat_state') && window.ArtifactsLoader && window.ArtifactsLoader._checklistProjectId) {
                    try { window.ArtifactsLoader.loadChecklist(window.ArtifactsLoader._checklistProjectId); } catch (_) {}
                }
                return;
            }
            
            // Reduced logging — only log non-chunk message types
            if (data.type !== 'ai_chunk' && data.type !== 'heartbeat') {
                console.log('WS message:', data.type, data.notification_type || '');
            }
            
            // Special handling for notifications - Use the same improved detection logic
            const isNotification = data.is_notification === true || 
                                  data.is_notification === "true" || 
                                  (data.notification_type && data.notification_type !== "");
                                  
            const isEarlyNotification = isNotification && 
                                       (data.early_notification === true || 
                                        data.early_notification === "true");
            
            // Log only actual notifications, not every chunk
            if (isNotification) {
                console.log('Notification:', data.notification_type, isEarlyNotification ? '(early)' : '', data.function_name || '');
            }
            
            // Log message content for troubleshooting empty messages
            if (data.type === 'ai_chunk' && data.is_final) {
                window.ChatArtifacts?.finish(messageContainer);
                console.log('Final AI chunk received - conversation saved');
            } else if (data.type === 'ai_chunk' && data.chunk === '') {
                console.log('Empty AI chunk received - this may be a typing indicator');
            } else if (data.type === 'message' && (!data.message || data.message.trim() === '')) {
                console.warn('Empty message content received in message event:', data);
            }
            
            switch (data.type) {
                case 'chat_history':
                    // Skip if conversation was already loaded via REST fetch
                    if (conversationLoadedViaRest) {
                        console.log('Skipping WS chat_history — already loaded via REST');
                        break;
                    }
                    // Handle chat history
                    clearChatMessages();
                    data.messages.forEach(msg => {
                        // Handle audio messages
                        if (msg.audio_file) {
                            // Create audio indicator for historical audio messages
                            const audioIndicator = document.createElement('div');
                            audioIndicator.className = 'message-audio';
                            audioIndicator.innerHTML = `
                                <div class="message-audio-container">
                                    <div class="message-audio-header">
                                        <i class="fas fa-microphone" style="font-size: 14px;"></i>
                                        Voice message
                                    </div>
                                    ${msg.audio_file.transcription ? `
                                        <div class="audio-transcription">
                                            ${msg.audio_file.transcription}
                                        </div>
                                    ` : ''}
                                </div>
                            `;
                            // For audio messages, don't pass content since transcription is in the indicator
                            addMessageToChat(msg.role, '', { audioIndicator: audioIndicator });
                        } else if (msg.role === 'assistant' && renderAssistantTimeline(msg)) {
                            // Ordered text/action phases restored from the saved offsets.
                        } else if ((msg.content && msg.content.trim() !== '') || savedAttachments(msg)) {
                            // Restore inline documents before their final summary, as in the live turn.
                            if (msg.role === 'assistant') renderSavedInlineArtifacts(msg);
                            addMessageToChat(msg.role, msg.content, savedAttachments(msg), null, msg.is_partial);
                        }
                        if (msg.role === 'assistant') {
                            if (!msg.content?.trim() && !assistantTimelineParts(msg)) renderSavedInlineArtifacts(msg);
                            if (!assistantTimelineParts(msg)) renderSavedInlineArtifacts(msg, true);
                            (msg.page_previews || msg.pagePreviews || []).forEach(p => p?.id && !p.kind && renderChatArtifact(p, {replay:true}));
                        }
                    });
                    scrollToBottom(true); // Force scroll when loading history
                    break;

                case 'message':
                    if (data.build_status && (!data.conversation_id || data.conversation_id !== currentConversationId)) break;
                    // Scope guard: a complete message (e.g. a preview launch summary) is
                    // broadcast to ALL of the user's connections. Only render it if it
                    // belongs to THIS project/conversation — otherwise a preview summary
                    // for another project (e.g. Kitereach) leaked into the open chat.
                    if (data.project_id && currentProjectId && data.project_id !== currentProjectId) break;
                    if (data.conversation_id && currentConversationId && data.conversation_id !== currentConversationId) break;
                    // Handle complete message
                    addMessageToChat(data.sender, data.message);
                    scrollToBottom(); // Incoming messages respect the reader’s scroll position
                    break;
                    
                case 'ai_chunk':
                    // Handle AI response chunk for streaming
                    // Skip entirely empty chunks that aren't typing indicators or final messages
                    // BUT don't skip notifications!
                    if (data.chunk === '' && !data.is_final && getLastAssistantMessage() && !data.is_notification) {
                        console.log('Skipping empty non-final chunk...');
                        break;
                    }
                    
                    handleAIChunk(data);
                    break;
                
                case 'tool_progress':
                    // Handle tool progress updates
                    handleToolProgress(data);
                    break;
                
                case 'stop_confirmed':
                    window.ChatArtifacts?.finish(messageContainer);
                    finalizeTrail('Stopped');
                    // Handle confirmation that generation was stopped
                    console.log('Generation stopped by server');

                    // Clean up orchestrator streaming marker
                    const stoppedBubble = document.querySelector('.orchestrator-streaming');
                    if (stoppedBubble) stoppedBubble.classList.remove('orchestrator-streaming');

                    // Remove tool activity indicator
                    const stoppedToolInd = document.querySelector('.tool-activity-indicator');
                    if (stoppedToolInd) stoppedToolInd.remove();

                    // If the user has already processed the stop locally, don't do anything
                    if (!stopRequested) {
                        // Remove typing indicator if it exists
                        const typingIndicator = document.querySelector('.typing-indicator');
                        if (typingIndicator) {
                            typingIndicator.remove();
                        }

                        // Check if there's an assistant message, if not add one
                        const assistantMessage = getLastAssistantMessage();
                        if (!assistantMessage) {
                            // No message was created yet, so create one with the stopped message
                            addMessageToChat('system', '*Generation stopped by server*');
                        }

                        // Re-enable input and restore send button
                        chatInput.disabled = false;
                        hideStopButton();
                    }

                    // Reset the flag
                    stopRequested = false;
                    break;
                    
                case 'heartbeat':
                    // Handle heartbeat - acknowledge it
                    lastHeartbeatResponse = Date.now();
                    socket.send(JSON.stringify({ type: 'heartbeat_ack' }));
                    
                    // Check if this is a heartbeat during operation
                    if (data.during_operation) {
                        console.log('Heartbeat during operation received - connection is alive');
                    }
                    break;
                    
                case 'sync_state_response':
                    // Handle state synchronization response
                    console.log('Received sync state response:', data);
                    
                    if (data.is_streaming) {
                        // Server says it's streaming but client isn't aware
                        {
                            // Reconcile the actual button DOM even if local state says active.
                            isStreaming = true;
                            chatInput.disabled = false;
                            showStopButton();
                        }
                    } else {
                        // Server says it's not streaming
                        if (isStreaming) {
                            console.log('Client thought it was streaming but server says no - resetting UI');
                            resetStreamingState();
                        }
                    }
                    break;
                    
                case 'error':
                    window.dispatchEvent(new Event('chat-voice-stop'));
                    finalizeTrail('Failed');
                    console.error('WebSocket error:', data.message);
                    
                    // Check if this is a token exhaustion error
                    if (data.message && (
                        data.message.includes('token limit') || 
                        data.message.includes('tokens. Please upgrade') ||
                        data.message.includes('reached your') ||
                        data.message.includes('token quota')
                    )) {
                        showTokenExhaustedPopup();
                    }
                    
                    // Display error message to user
                    const errorMsg = document.createElement('div');
                    errorMsg.className = 'error-message';
                    errorMsg.textContent = data.message;
                    messageContainer.appendChild(errorMsg);
                    scrollToBottom();

                    // In case of error, FULLY restore UI — otherwise the "Thinking…"
                    // indicator (and the streaming lock) stay stuck forever when the
                    // server aborts a hung generation. Remove every typing indicator and
                    // reset the streaming flag so the next message actually sends.
                    document.querySelectorAll('.typing-indicator').forEach(function(el){ el.remove(); });
                    isStreaming = false;
                    chatInput.disabled = false;
                    hideStopButton();
                    break;
                    
                case 'token_usage_updated':
                    // Update the daily token usage display
                    if (window.updateDailyTokens) {
                        window.updateDailyTokens();
                    }
                    break;

                case 'ticket_finished':
                    if (!data.conversation_id || data.conversation_id !== currentConversationId) break;
                    // Scope guard: ticket cards broadcast to ALL of the user's connections.
                    // Only render for the project whose chat is open — otherwise another
                    // project's "Ticket Failed" card leaked into this conversation.
                    if (data.publicProjectId && currentProjectId && data.publicProjectId !== currentProjectId) break;
                    // Individual ticket completed or failed
                    const ticketMsg = document.createElement('div');
                    const isFailure = data.status === 'failed';
                    ticketMsg.className = `system-message ticket-${isFailure ? 'failed' : 'complete'}`;
                    ticketMsg.innerHTML = isFailure
                        ? `<strong>⚠ Ticket Failed</strong><br>${escapeHtmlSafe(data.message || "")}`
                        : `<strong>✓ Ticket Complete</strong><br>${escapeHtmlSafe(data.message || "")}`;
                    messageContainer.appendChild(ticketMsg);
                    scrollToBottom();
                    break;

                case 'batch_complete':
                    if (!data.conversation_id || data.conversation_id !== currentConversationId) break;
                    // Scope guard (see ticket_finished) — don't leak another project's
                    // build-chain summary into this conversation.
                    if (data.publicProjectId && currentProjectId && data.publicProjectId !== currentProjectId) break;
                    // All tickets in a project have finished executing
                    const batchMsg = document.createElement('div');
                    const hasFails = data.status === 'partial';
                    batchMsg.className = `system-message batch-complete ${hasFails ? 'has-failures' : ''}`;
                    batchMsg.innerHTML = hasFails
                        ? `<strong>⚠ Build Chain Finished</strong><br>${escapeHtmlSafe(data.message || "")}`
                        : `<strong>✓ Build Complete</strong><br>${escapeHtmlSafe(data.message || "")}`;
                    messageContainer.appendChild(batchMsg);
                    scrollToBottom();
                    break;

                default:
                    // Forward unhandled message types to agent handler (if loaded)
                    if (typeof window.__handleAgentWsMessage__ === 'function') {
                        window.__handleAgentWsMessage__(data);
                    }
                    break;
            }
        };
        
        socket.onclose = function(event) {
            if (event.target !== socket) return;
            window.dispatchEvent(new CustomEvent('chat-voice-stop', {detail:{reason:'disconnected'}}));
            stopHeartbeat();
            stopConnectionMonitor();
            isSocketConnected = false;
            
            // If we were streaming when connection was lost, reset the UI state
            if (isStreaming) {
                console.log('Connection lost while streaming, resetting UI state');
                resetStreamingState();
            }
            
            if (event.wasClean) {
                console.log(`WebSocket connection closed cleanly, code=${event.code}, reason=${event.reason}`);
            } else {
                console.error('WebSocket connection died');
                
                // Save current input as draft
                if (chatInput.value.trim()) {
                    saveDraftMessage(chatInput.value);
                }
                
                // Show connection lost indicator
                showConnectionStatus('disconnected');
                
                // Attempt to reconnect with exponential backoff
                if (reconnectAttempts < maxReconnectAttempts) {
                    const delay = reconnectDelay * Math.pow(1.5, reconnectAttempts);
                    reconnectAttempts++;
                    
                    console.log(`Attempting to reconnect (attempt ${reconnectAttempts}/${maxReconnectAttempts}) in ${delay}ms...`);
                    showConnectionStatus('reconnecting', reconnectAttempts, maxReconnectAttempts);
                    
                    setTimeout(() => {
                        connectWebSocket();
                    }, delay);
                } else {
                    showConnectionStatus('failed');
                    console.error('Max reconnection attempts reached');
                }
            }
        };
        
        socket.onerror = function(error) {
            console.error('WebSocket error:', error);
            isSocketConnected = false;
        };
    }
    
    // Function to handle AI response chunks
    function handleAIChunk(data) {
        // Handle chunked messages first
        if (data.is_chunked) {
            console.log(`Received chunk ${data.chunk_sequence}/${data.total_chunks} for sequence ${data.sequence}`);
            
            // Initialize buffer for this sequence if needed
            if (!chunkBuffers[data.sequence]) {
                chunkBuffers[data.sequence] = {
                    chunks: {},
                    totalChunks: data.total_chunks,
                    receivedChunks: 0
                };
            }
            
            // Store the chunk
            chunkBuffers[data.sequence].chunks[data.chunk_sequence] = data.chunk;
            chunkBuffers[data.sequence].receivedChunks++;
            
            // Check if we have all chunks
            if (chunkBuffers[data.sequence].receivedChunks === data.total_chunks) {
                // Reassemble the message
                let fullContent = '';
                for (let i = 0; i < data.total_chunks; i++) {
                    fullContent += chunkBuffers[data.sequence].chunks[i] || '';
                }
                
                // Clean up the buffer
                delete chunkBuffers[data.sequence];
                
                // Process the reassembled message
                data.chunk = fullContent;
                data.is_chunked = false;
                console.log('Reassembled full message:', fullContent.length, 'characters');
            } else {
                // Still waiting for more chunks
                console.log(`Waiting for ${data.total_chunks - chunkBuffers[data.sequence].receivedChunks} more chunks`);
                return;
            }
        }
        
        // Handle sequence validation
        if (data.sequence !== undefined) {
            if (data.sequence < expectedSequence) {
                console.warn(`Received old sequence ${data.sequence}, expected ${expectedSequence}. Ignoring.`);
                return;
            } else if (data.sequence > expectedSequence) {
                console.warn(`Received future sequence ${data.sequence}, expected ${expectedSequence}. Messages may be out of order.`);
            }
            expectedSequence = data.sequence + 1;
        }
        
        const chunk = data.chunk;
        const isFinal = data.is_final;
        // Transport heartbeats do not count as agent progress; only actual chunks do.
        touchTrail();
        
        // Debug logging only for notifications (skip for regular text chunks to reduce noise)
        if (data.is_notification || data.notification_type) {
            console.log('handleAIChunk notification:', data.notification_type, data.function_name);
        }
        
        
        // Fix notification detection by checking for either boolean true, string "true", or existence of notification_type
        // This handles cases where is_notification is undefined but we still want to process regular chunks
        const isNotification = data.is_notification === true || 
                              data.is_notification === "true" || 
                              (data.notification_type && data.notification_type !== "");
                              
        // Check if this is an early notification
        const isEarlyNotification = isNotification && 
                                   (data.early_notification === true || 
                                    data.early_notification === "true");
        
        // Reduced debug logging — only log notifications
        if (isNotification) {
            console.log("Notification:", data.notification_type, isEarlyNotification ? "(early)" : "", data.function_name || "");
        }
        
        if (!isNotification && typeof chunk === 'string') voiceReplyText += chunk;

        if (isFinal) {
            const reason = data.end_reason;
            if (data.check_chatgpt_connection) window.ChatGPTConnection?.check(document.querySelector('#chat-form'));
            if (data.computer_sign_in) window.ComputerSignIn?.show(data.computer_sign_in, document.querySelector('#chat-form'));
            finalizeTrail(reason === 'error' ? 'Failed'
                : reason === 'stop' || reason === 'user_stop' || reason === 'stopped' ? 'Stopped'
                : reason && reason !== 'complete' ? 'Interrupted — ' + reason
                : undefined);
            // Final chunk with metadata
            console.log('AI response complete');

            // If this is the first (and only) chunk with content, create a message bubble
            if (chunk && !currentStreamingEl) {
                const typingInd = document.querySelector('.typing-indicator');
                if (typingInd) typingInd.remove();
                addMessageToChat('assistant', chunk);
                currentStreamingEl = getLastAssistantMessage();
            }

            // Skip creating a message if it's empty (likely just the final signal after a stop)
            if (chunk === '' && document.querySelector('.message.system:last-child')) {
                console.log('Skipping empty final chunk after stopped generation');
            }
            
            // Update conversation ID and other metadata if provided
            if (data.conversation_id) {
                currentConversationId = data.conversation_id;
                window.currentConversationId = currentConversationId;  // Sync to global
                window.dispatchEvent(new Event('chat-conversation-changed'));

                // Update URL with conversation ID
                const url = new URL(window.location);
                url.searchParams.set('conversation_id', currentConversationId);
                window.history.pushState({}, '', url);
            }
            
            if (data.provider) {
                currentProvider = data.provider;
            }
            
            if (data.project_id) {
                currentProjectId = data.project_id;
                window.currentProjectId = currentProjectId;
            }
            
            // Check if this is the final chunk
            if (data.is_final) {
                // Streaming is complete — do a final markdown render to
                // ensure any pending debounced content is fully parsed.
                const finalMsg = currentStreamingEl || getLastAssistantMessage();
                if (finalMsg) {
                    const contentEl = finalMsg.querySelector('.message-content');
                    if (contentEl) {
                        // Clear any pending debounce timer
                        if (contentEl._markdownTimer) {
                            clearTimeout(contentEl._markdownTimer);
                            contentEl._markdownTimer = null;
                        }
                        const raw = contentEl.getAttribute('data-raw-content') || '';
                        if (raw) {
                            contentEl.innerHTML = marked.parse(raw);
                            contentEl._plainTail = null;
                        }
                    }
                }

                isStreaming = false;
                window.__isAgentStreaming__ = false;
                finishMessageDisplay(finalMsg);
                currentStreamingEl = null;

                // Clean up orchestrator streaming marker
                const streamingBubble = document.querySelector('.orchestrator-streaming');
                if (streamingBubble) streamingBubble.classList.remove('orchestrator-streaming');

                // If a connector_connected event arrived mid-stream and got
                // queued (silent enable case), flush it now — the original
                // stream is done so the server-side guard won't drop the
                // resend, and the WS-only resubmit won't duplicate the user
                // bubble.
                if (window.__pendingResubmit__ && typeof window.__handleAgentWsMessage__ === 'function') {
                    const toolkit = window.__pendingResubmit__;
                    window.__pendingResubmit__ = null;
                    console.log('[chat] flushing queued resubmit for toolkit:', toolkit);
                    // Tiny delay so the server marks isStreaming=false before our resend arrives
                    setTimeout(function () {
                        window.__handleAgentWsMessage__({ type: 'connector_connected', toolkit: toolkit, agent_id: null });
                    }, 100);
                }

                // Remove typing indicator if still present
                const typingIndicator = document.querySelector('.typing-indicator');
                if (typingIndicator) {
                    typingIndicator.remove();
                }

                // Re-enable the input
                chatInput.disabled = false;
                chatInput.focus();

                // Restore send button
                hideStopButton();

                window.dispatchEvent(new CustomEvent('chat-voice-reply', { detail: {
                    text: voiceReplyText || finalMsg?.querySelector('.message-content')?.getAttribute('data-raw-content') || '',
                    reason: data.end_reason,
                    error: data.error_message
                }}));
                voiceReplyText = '';

                // Turn complete → clear the persistent working indicator.
                removeFunctionCallIndicator(false, true);

                // Reset the stop requested flag
                stopRequested = false;
            }
            
            // Reload the conversations list to include the new one
            if (data.conversation_id) {
                loadConversations();
            }
            
            // Only return if this is the final chunk
            if (data.is_final) {
                return;
            }
        }
        
        // Handle early notifications (show a function call indicator but don't open artifacts yet)
        if (data.notification_type === 'text_boundary') {
            beginResponseBlock();
            return;
        }
        if (isEarlyNotification && data.function_name) {
            window.dispatchEvent(new CustomEvent('chat-voice-progress', {detail:{tool:data.function_name}}));
            showStopButton();
            finishMessageDisplay(currentStreamingEl);
            currentStreamingEl = null;
            // Remove typing indicator — the tool pill replaces it
            const typingInd = document.querySelector('.typing-indicator');
            if (typingInd) typingInd.remove();

            // Show/UPDATE the persistent tool indicator (no remove → no flicker).
            showFunctionCallIndicator(data.function_name, { investigation: data.investigation });

            // Also show the tool progress indicator for long-running extraction functions
            if (['extract_features', 'extract_personas'].includes(data.function_name)) {
                handleToolProgress({
                    tool_name: data.function_name,
                    message: `Starting ${data.function_name.replace('_', ' ')}...`,
                    progress_percentage: 0
                });
            }

            scrollToBottom();
            return;
        }
        
        // Where the turn is when it runs elsewhere ("Waiting for your computer…",
        // "Claude Code on Ana's Mac is working…"): shown as a step, never dropped.
        if (data.notification_type === 'status' && (data.detail || data.message)) {
            showStopButton(false);
            trailStep({ detail: data.detail || data.message, icon: 'fa-desktop' });
            scrollToBottom();
            return;
        }

        // Handle orchestrator notifications
        if (data.notification_type && data.notification_type.startsWith('orchestrator_')) {
            handleOrchestratorNotification(data);
            return;
        }

        // Condensing a long conversation is visible, never a silent pause.
        if (data.notification_type === 'context_compaction') {
            showContextCondense(data.phase === 'done' ? 'done' : 'working', data.phase === 'progress' ? { done: data.done, total: data.total } : null);
            return;
        }

        // Specific action of the current tool (args now known) → update the live indicator.
        if (data.notification_type === 'tool_detail') {
            showStopButton();
            if (data.warning) {
                trailStep({ detail: data.detail, tool: data.function_name, warning: true });
                return;
            }
            // Ensure the indicator exists (in case the detail beats the early notification),
            // then set its second line.
            if (!messageContainer.querySelector('.function-call-indicator')) {
                showFunctionCallIndicator(data.function_name, { investigation: data.investigation, detail: data.detail, key: data.tool_call_id });
            } else {
                // The pill already exists — only its second line changes. Rebuilding
                // it here is what replayed the enter animation on every tool call.
                setToolDetail(null, data.detail);
            }
            scrollToBottom();
            return;
        }

        // Handle regular (completion) notifications
        if (isNotification && !isEarlyNotification) {
            console.log('Completion notification:', data.notification_type);
            
            // Check if this is ANY notification with file_id (for debugging)
            if (data.file_id) {
                console.log('==================================================');
                console.log('==================================================');
            }
            
            // Handle ask_user notification — render inline card with checkboxes
            if (data.notification_type === 'ask_user') {
                console.log('ask_user raw payload:', JSON.stringify(data).slice(0, 800));

                // Waiting on the user — the assistant genuinely stopped working.
                finalizeTrail('Waiting for your answer');
                removeFunctionCallIndicator(false, true);

                // Normalize: support both new questions[] format and legacy single-question format
                let sections;
                if (data.questions && Array.isArray(data.questions) && data.questions.length > 0) {
                    sections = data.questions;
                } else if (data.questions && !Array.isArray(data.questions)) {
                    sections = [data.questions];
                } else if (data.suggestions && Array.isArray(data.suggestions) && data.suggestions.length > 0) {
                    // Legacy format: question + suggestions at top level
                    sections = [{
                        question: data.question || 'Choose an option',
                        suggestions: data.suggestions,
                        context: data.context || '',
                    }];
                } else {
                    // Empty questions — nothing to render, skip
                    console.warn('ask_user notification has no questions/suggestions, skipping');
                    return;
                }

                const totalSections = sections.length;
                let currentIdx = 0;

                // Per-section selections: array of { selected: Set, customText: string }
                const sectionState = sections.map(function() {
                    return { selected: new Set(), customText: '' };
                });

                // Build the card
                const card = document.createElement('div');
                card.className = 'ask-user-card';

                // Build each section
                const sectionEls = [];
                sections.forEach(function(sec, sIdx) {
                    const sectionDiv = document.createElement('div');
                    sectionDiv.className = 'ask-user-section' + (sIdx === 0 ? ' active' : '');

                    // Section header
                    const hdr = document.createElement('div');
                    hdr.className = 'ask-user-section-header';
                    const h4 = document.createElement('h4');
                    h4.textContent = sec.question;
                    hdr.appendChild(h4);
                    if (totalSections > 1) {
                        const badge = document.createElement('span');
                        badge.className = 'ask-user-section-badge';
                        badge.textContent = (sIdx + 1) + ' / ' + totalSections;
                        hdr.appendChild(badge);
                    }
                    sectionDiv.appendChild(hdr);

                    // Context
                    if (sec.context) {
                        const ctx = document.createElement('div');
                        ctx.className = 'ask-user-section-context';
                        ctx.textContent = sec.context;
                        sectionDiv.appendChild(ctx);
                    }

                    // Options list
                    const list = document.createElement('ul');
                    list.className = 'ask-user-options-list';

                    const customInput = document.createElement('input');
                    customInput.type = 'text';
                    customInput.className = 'ask-user-custom-input';
                    customInput.placeholder = 'Type your answer...';
                    customInput.style.display = 'none';
                    customInput.addEventListener('input', function() {
                        sectionState[sIdx].customText = customInput.value;
                    });

                    const allOpts = sec.suggestions.concat(['Something else']);

                    allOpts.forEach(function(opt, oIdx) {
                        const isSomethingElse = oIdx === allOpts.length - 1;
                        const row = document.createElement('li');
                        row.className = 'ask-user-option-row';

                        const checkbox = document.createElement('span');
                        checkbox.className = 'ask-user-option-checkbox';

                        const label = document.createElement('span');
                        label.className = 'ask-user-option-label';
                        label.textContent = opt;

                        row.appendChild(checkbox);
                        row.appendChild(label);
                        list.appendChild(row);

                        if (isSomethingElse) list.appendChild(customInput);

                        row.addEventListener('click', function() {
                            const state = sectionState[sIdx];
                            const isChecked = row.classList.toggle('checked');
                            checkbox.textContent = isChecked ? '✓' : '';

                            if (isChecked) {
                                state.selected.add(opt);
                            } else {
                                state.selected.delete(opt);
                            }

                            if (isSomethingElse) {
                                customInput.style.display = isChecked ? 'block' : 'none';
                                if (isChecked) customInput.focus();
                            }

                            updateFooter();
                        });
                    });

                    sectionDiv.appendChild(list);
                    sectionEls.push(sectionDiv);
                    card.appendChild(sectionDiv);
                });

                // Footer
                const footer = document.createElement('div');
                footer.className = 'ask-user-footer';
                const countSpan = document.createElement('span');
                countSpan.className = 'ask-user-count';
                const footerBtns = document.createElement('div');
                footerBtns.className = 'ask-user-footer-buttons';
                const skipBtn = document.createElement('button');
                skipBtn.className = 'ask-user-skip-btn';
                skipBtn.textContent = 'Skip';
                const nextBtn = document.createElement('button');
                nextBtn.className = 'ask-user-next-btn';
                nextBtn.textContent = 'Next';
                const submitBtn = document.createElement('button');
                submitBtn.className = 'ask-user-submit-btn';
                submitBtn.textContent = 'Submit';

                footerBtns.appendChild(skipBtn);
                if (totalSections > 1) footerBtns.appendChild(nextBtn);
                footerBtns.appendChild(submitBtn);
                footer.appendChild(countSpan);
                footer.appendChild(footerBtns);
                card.appendChild(footer);

                function showSection(idx) {
                    currentIdx = idx;
                    sectionEls.forEach(function(el, i) {
                        el.classList.toggle('active', i === idx);
                    });
                    updateFooter();
                }

                function updateFooter() {
                    if (!sectionState[currentIdx]) return;
                    const n = sectionState[currentIdx].selected.size;
                    countSpan.textContent = n + ' selected';

                    const isLast = currentIdx === totalSections - 1;
                    if (totalSections > 1) {
                        nextBtn.style.display = isLast ? 'none' : '';
                        nextBtn.disabled = n === 0;
                    }
                    submitBtn.style.display = isLast ? '' : 'none';
                    submitBtn.disabled = n === 0;
                }
                updateFooter();

                function dismissCard(message) {
                    card.classList.add('dismissed');
                    chatInput.value = message;
                    chatForm.dispatchEvent(new Event('submit'));
                }

                nextBtn.addEventListener('click', function() {
                    if (currentIdx < totalSections - 1) showSection(currentIdx + 1);
                    scrollToBottom();
                });

                submitBtn.addEventListener('click', function() {
                    // Collect answers from all sections
                    const parts = [];
                    sectionState.forEach(function(state, sIdx) {
                        const choices = [];
                        state.selected.forEach(function(s) {
                            if (s === 'Something else') {
                                var custom = state.customText.trim();
                                if (custom) choices.push(custom);
                            } else {
                                choices.push(s);
                            }
                        });
                        if (choices.length > 0) {
                            if (totalSections > 1) {
                                const answerText = choices.length === 1
                                    ? choices[0]
                                    : choices.map(function(c) { return '- ' + c; }).join('\n   ');
                                parts.push('Q: ' + sections[sIdx].question + '\nA: ' + answerText);
                            } else {
                                parts.push(choices.join(', '));
                            }
                        }
                    });
                    if (parts.length === 0) return;
                    dismissCard(parts.join('\n\n'));
                });

                skipBtn.addEventListener('click', function() {
                    dismissCard('Skip — proceed with your best judgment');
                });

                // Add card into message container (where all messages live)
                messageContainer.appendChild(card);
                scrollToBottom();
                return;
            }

            // Handle confirm_action notification — blocking Yes/No permission popup
            if (data.notification_type === 'confirm_action') {
                // Blocking Yes/No — work is paused until they answer.
                finalizeTrail('Waiting for your approval');
                removeFunctionCallIndicator(false, true);

                const title = data.title || 'Proceed?';
                const summary = data.summary || '';
                const confirmLabel = data.confirmLabel || 'Yes, go ahead';
                const cancelLabel = data.cancelLabel || 'No, let me adjust';

                const card = document.createElement('div');
                card.className = 'confirm-action-card';

                const body = document.createElement('div');
                body.className = 'confirm-action-body';

                const h4 = document.createElement('h4');
                h4.className = 'confirm-action-title';
                h4.textContent = title;
                body.appendChild(h4);

                if (summary) {
                    const p = document.createElement('div');
                    p.className = 'confirm-action-summary';
                    p.textContent = summary;
                    body.appendChild(p);
                }
                card.appendChild(body);

                const footer = document.createElement('div');
                footer.className = 'confirm-action-footer';

                const noBtn = document.createElement('button');
                noBtn.className = 'confirm-action-no-btn';
                noBtn.textContent = cancelLabel;

                const yesBtn = document.createElement('button');
                yesBtn.className = 'confirm-action-yes-btn';
                yesBtn.textContent = confirmLabel;

                footer.appendChild(noBtn);
                footer.appendChild(yesBtn);
                card.appendChild(footer);

                let answered = false;
                function lockCard() {
                    answered = true;
                    card.classList.add('dismissed');
                }

                yesBtn.addEventListener('click', function() {
                    if (answered) return;
                    lockCard();
                    chatInput.value = 'Yes, go ahead.';
                    chatForm.dispatchEvent(new Event('submit'));
                });

                noBtn.addEventListener('click', function() {
                    if (answered) return;
                    lockCard();
                    // Don't auto-send — let the user say what to change.
                    if (chatInput) {
                        chatInput.focus();
                        chatInput.placeholder = 'What would you like to change?';
                    }
                });

                messageContainer.appendChild(card);
                scrollToBottom();
                return;
            }

            // Handle open_app notification
            if (data.notification_type === 'open_app' && data.app_url) {

                // Switch to apps tab
                if (window.loadTabData) {
                    window.loadTabData('apps');
                }

                // Get elements
                const appEmpty = document.getElementById('app-empty');
                const appLoading = document.getElementById('app-loading');
                const appFrameContainer = document.getElementById('app-frame-container');
                const appIframe = document.getElementById('app-iframe');
                const appUrlInput = document.getElementById('app-url-input');
                const appUrlPanel = document.getElementById('app-url-panel');

                if (appIframe && appFrameContainer) {
                    // Show loading
                    if (appEmpty) appEmpty.style.display = 'none';
                    if (appLoading) appLoading.style.display = 'block';
                    if (appFrameContainer) appFrameContainer.style.display = 'none';

                    // Set URL in input field
                    if (appUrlInput) {
                        appUrlInput.value = data.app_url;
                    }

                    // Show URL panel
                    if (appUrlPanel) {
                        appUrlPanel.style.display = 'block';
                    }

                    // Load URL in iframe
                    appIframe.onload = function() {
                        if (appLoading) appLoading.style.display = 'none';
                        if (appFrameContainer) appFrameContainer.style.display = 'flex';
                    };

                    appIframe.onerror = function(e) {
                        console.error('[Chat] Error loading app iframe:', e);
                        if (appLoading) appLoading.style.display = 'none';
                        if (appEmpty) {
                            appEmpty.style.display = 'block';
                            appEmpty.innerHTML = `
                                <div class="empty-state-icon">
                                    <i class="fas fa-exclamation-triangle"></i>
                                </div>
                                <div class="empty-state-text">
                                    Error loading app. Please check if the server is running.
                                </div>
                            `;
                        }
                    };

                    appIframe.src = data.app_url;

                }

                return; // Don't process further
            }

            // Legacy broadcasts only refresh saved collections; cards arrive on this chat's stream.
            if (data.notification_type === 'ticket_stream' || data.notification_type === 'file_stream') {
                const pid = currentProjectId || extractProjectIdFromPath();
                if (data.notification_type === 'ticket_stream') window.ArtifactsLoader?.loadChecklist?.(pid);
                else if (data.is_complete) window.ArtifactsLoader?.loadFileBrowser?.(pid);
                return;
            }
            if (data.notification_type === 'document_stream') {
                window.ChatArtifacts?.stream(messageContainer, data, currentProjectId || extractProjectIdFromPath());
                scrollToBottom();
                return;
            }
            if (data.notification_type === 'chat_artifact' && data.artifact) {
                renderChatArtifact(data.artifact, {callId: data.tool_call_id});
                return;
            }

            // A rendered page preview. This MUST be handled before the file_id branch
            // below: the preview is a saved document, so that branch would treat it as a
            // document save, open the artifacts panel and return — which is exactly why
            // the card never appeared.
            if (data.notification_type === 'page_preview' && data.file_id) {
                renderPagePreview(data.file_id, data.file_name);
                const pid = currentProjectId || extractProjectIdFromPath?.();
                if (pid && window.ArtifactsLoader && typeof window.ArtifactsLoader.loadFileBrowser === 'function') {
                    setTimeout(() => window.ArtifactsLoader.loadFileBrowser(pid), 200);
                }
                return;
            }

            // Check if this is a document save notification with file_id
            // Handle any notification with a file_id as a potential document save, except for non-document types
            const nonDocumentTypes = ['features', 'personas', 'execute_command', 'command_output', 'start_server', 'checklist', 'open_app', 'ticket_stream']; // file_stream omitted: streaming chunks have no file_id, so the data.file_id guard already filters them; the is_complete notification needs to reach handleDocumentSaved
            if (data.file_id && !nonDocumentTypes.includes(data.notification_type)) {

                if (window.ArtifactsLoader && typeof window.ArtifactsLoader.handleDocumentSaved === 'function') {
                    window.ArtifactsLoader.handleDocumentSaved(data);
                    // Also refresh the file list so new file appears in the browser
                    const projectIdForRefresh = currentProjectId || extractProjectIdFromPath?.();
                    if (projectIdForRefresh && typeof window.ArtifactsLoader.loadFileBrowser === 'function') {
                        setTimeout(() => window.ArtifactsLoader.loadFileBrowser(projectIdForRefresh), 200);
                    }
                    return; // Don't process further
                } else {
                    console.error('[Chat] ArtifactsLoader.handleDocumentSaved not available!');
                    console.log('[Chat] handleDocumentSaved exists:', !!(window.ArtifactsLoader && window.ArtifactsLoader.handleDocumentSaved));
                }
            }

            // Show a function call indicator in the UI for the function that generated this notification
            const functionName = data.notification_type === 'features' ? 'extract_features' : 
                               data.notification_type === 'personas' ? 'extract_personas' : 
                               data.notification_type === 'execute_command' ? 'execute_command' : 
                               data.notification_type === 'command_output' ? 'execute_command' : 
                               data.notification_type === 'start_server' ? 'start_server' : 
                               data.notification_type === 'implementation' ? 'save_implementation' : 
                               data.notification_type === 'prd' ? 'create_prd' :
                               data.notification_type === 'file_stream' ? 'stream_file_content' :
                               data.notification_type === 'design' ? 'design_schema' :
                               data.notification_type === 'design_preview' ? 'generate_design_preview' :
                               data.notification_type === 'tickets' ? 'generate_tickets' :
                               data.notification_type === 'checklist' ? 'checklist_tickets' :
                               data.notification_type === 'ticket_stream' ? 'create_tickets' :
                               data.function_name || data.notification_type;

            // Dispatch event for design preview to refresh canvas
            if (data.notification_type === 'design_preview') {
                document.dispatchEvent(new CustomEvent('designPreviewGenerated', { detail: data }));
            }
            
            // Remove any previous function call indicators — but NOT during
            // file_stream content streaming (those are ongoing chunks, not completion)
            if (data.notification_type !== 'file_stream') {
                if (turnActive) {
                    // A tool finished but the turn hasn't. The model is now reasoning
                    // about what it just read, which can take 30s with nothing streaming.
                    // Keep the pill and say so, rather than leaving the last tool's
                    // stale action up — or, as before, blanking the screen entirely.
                    setToolDetail(null, 'Thinking…');
                } else {
                    removeFunctionCallIndicator();
                }

                // Remove tool execution indicator
                const toolExecutionIndicator = document.querySelector('.tool-execution-indicator');
                if (toolExecutionIndicator) {
                    toolExecutionIndicator.remove();
                }
            }
            
            
            // Check if we have a valid project ID from somewhere
            if (!currentProjectId) {
                // Only use extractProjectIdFromPath
                const pathProjectId = extractProjectIdFromPath();
                
                if (!pathProjectId) {
                    throw new Error('No project ID found in path. Expected format: /chat/project/{id}/');
                }
                
                console.log(`Using project ID from path: ${pathProjectId}`);
                currentProjectId = pathProjectId;
                window.currentProjectId = currentProjectId;
            }
            
            // If still no project ID, we can't proceed with loading artifacts
            if (!currentProjectId) {
                console.error('Unable to determine project ID for notification! Cannot load artifacts.');
                // Try to at least open the panel even if we can't load content
                if (window.ArtifactsPanel && typeof window.ArtifactsPanel.toggle === 'function') {
                    console.log('Opening artifacts panel with forceOpen=true');
                    try {
                        window.ArtifactsPanel.toggle(true); // Use forceOpen parameter to ensure it opens
                        console.log('ArtifactsPanel.toggle called successfully');
                        
                        // Double check if panel is actually open now
                        const panel = document.getElementById('artifacts-panel');
                        if (panel) {
                            console.log('Panel element found, expanded status:', panel.classList.contains('expanded'));
                            if (!panel.classList.contains('expanded')) {
                                console.log('Panel still not expanded after toggle, forcing expanded class');
                                panel.classList.add('expanded');
                                document.querySelector('.app-container')?.classList.add('artifacts-expanded');
                                document.getElementById('artifacts-button')?.classList.add('active');
                            }
                        } else {
                            console.error('Could not find artifacts-panel element in DOM');
                        }
                    } catch (err) {
                        console.error('Error toggling artifacts panel:', err);
                    }
                } else {
                    console.error('ArtifactsPanel not available!', window.ArtifactsPanel);
                }
                return;
            }
            
            console.log('\n\nArtifacts Panel Status:');
            console.log('ArtifactsPanel available:', !!window.ArtifactsPanel);
            console.log('Toggle function available:', !!(window.ArtifactsPanel && typeof window.ArtifactsPanel.toggle === 'function'));
            
            // Make sure artifacts panel is visible
            let panelOpenSuccess = false;
            
            // For file streaming, we should open the artifacts panel
            if (data.notification_type === 'file_stream') {
                console.log(`${data.notification_type} detected - checking if artifacts panel is open`);
                
                // Check if panel is already open
                const panel = document.getElementById('artifacts-panel');
                const isPanelOpen = panel && panel.classList.contains('expanded');
                
                if (!isPanelOpen) {
                    console.log('Panel is not open, opening it now');
                    // Try multiple methods to ensure panel opens
                    if (window.ArtifactsPanel && typeof window.ArtifactsPanel.toggle === 'function') {
                        console.log('Opening artifacts panel using ArtifactsPanel.toggle');
                        try {
                            window.ArtifactsPanel.toggle(true); // Force open
                            panelOpenSuccess = true;
                        } catch (err) {
                            console.error('Error opening artifacts panel for stream:', err);
                        }
                    }
                    
                    // Also try direct DOM manipulation as backup
                    if (!panelOpenSuccess) {
                        console.log('Trying direct DOM manipulation to open panel');
                        const appContainer = document.querySelector('.app-container');
                        const button = document.getElementById('artifacts-button');
                        
                        if (panel) {
                            panel.classList.add('expanded');
                            if (appContainer) appContainer.classList.add('artifacts-expanded');
                            if (button) button.classList.add('active');
                            panelOpenSuccess = true;
                            console.log('Panel opened via direct DOM manipulation');
                        }
                    }
                } else {
                    console.log('Panel is already open, skipping toggle to prevent reload');
                    panelOpenSuccess = true;
                }
            }

            // Update logic to pop open the artifacts panel when needed
            
            // if (window.ArtifactsPanel && typeof window.ArtifactsPanel.toggle === 'function') {
            //     console.log('Opening artifacts panel with ArtifactsPanel.toggle');
            //     try {
            //         window.ArtifactsPanel.toggle(true); // Use forceOpen parameter to ensure it opens
            //         console.log('ArtifactsPanel.toggle called successfully');
                    
            //         // Double check if panel is actually open now
            //         const panel = document.getElementById('artifacts-panel');
            //         if (panel) {
            //             console.log('Panel element found, expanded status:', panel.classList.contains('expanded'));
            //             panelOpenSuccess = panel.classList.contains('expanded');
                        
            //             if (!panelOpenSuccess) {
            //                 console.log('Panel still not expanded after toggle, adding expanded class directly');
            //                 panel.classList.add('expanded');
            //                 document.querySelector('.app-container')?.classList.add('artifacts-expanded');
            //                 document.getElementById('artifacts-button')?.classList.add('active');
            //                 panelOpenSuccess = true;
            //             }
            //         } else {
            //             console.error('Could not find artifacts-panel element in DOM');
            //         }
            //     } catch (err) {
            //         console.error('Error toggling artifacts panel:', err);
            //     }
            // } else {
            //     console.error('ArtifactsPanel not available!', window.ArtifactsPanel);
            // }
            
            // If the panel still isn't open, try the direct approach
            // if (!panelOpenSuccess && window.forceOpenArtifactsPanel) {
            //     console.log('Using forceOpenArtifactsPanel as fallback');
            //     window.forceOpenArtifactsPanel(data.notification_type);
            //     panelOpenSuccess = true;
            // }
            
            // Last resort - direct DOM manipulation if all else fails
            // if (!panelOpenSuccess) {
            //     console.log('Attempting direct DOM manipulation to open panel');
            //     try {
            //         // Try to manipulate DOM directly
            //         const panel = document.getElementById('artifacts-panel');
            //         const appContainer = document.querySelector('.app-container');
            //         const button = document.getElementById('artifacts-button');
                    
            //         if (panel && appContainer) {
            //             panel.classList.add('expanded');
            //             appContainer.classList.add('artifacts-expanded');
            //             if (button) button.classList.add('active');
            //             console.log('Panel forced open with direct DOM manipulation');
            //             panelOpenSuccess = true;
            //         }
            //     } catch (e) {
            //         console.error('Error in direct DOM manipulation:', e);
            //     }
            // }
            
            console.log('\n\nTab Switching Status:');
            console.log('switchTab available:', !!window.switchTab);
            console.log('notification_type available:', !!data.notification_type);
            
            // Switch to the appropriate tab
            if (window.switchTab && data.notification_type) {
                console.log(`Notification type: ${data.notification_type}`);

                // Only switch tabs for specific notification types (docs and tickets creation)
                const allowedTabSwitches = [
                    'prd',
                    'file_stream',
                    'file_saved',
                    'checklist',           // Mapped from create_tickets in backend
                    'create_tickets',      // In case it's not mapped
                    'create_checklist_tickets',
                    'tickets'
                ];

                // Skip tab switching for notification types not in the allowed list
                if (!allowedTabSwitches.includes(data.notification_type)) {
                    console.log(`Skipping tab switch for notification type: ${data.notification_type}`);
                } else {

                // Map notification types to actual tab names
                const tabMapping = {
                    'prd': 'filebrowser',  // Map prd to filebrowser tab
                    'file_stream': 'filebrowser',  // Map file_stream to filebrowser tab
                    'file_saved': 'filebrowser',   // Map file_saved to filebrowser tab
                    'tickets': 'checklist',
                    'checklist': 'checklist',      // Already the correct tab name
                    'create_checklist_tickets': 'checklist',
                    'create_tickets': 'checklist'  // Map create_tickets to checklist tab
                };

                // Use mapped tab if original doesn't exist
                const targetTab = tabMapping[data.notification_type] || data.notification_type;
                
                // Check if we're already on the target tab to avoid redundant switching during streaming
                const currentActiveTab = document.querySelector('.tab-button.active')?.getAttribute('data-tab');
                const isStreamingNotification = data.notification_type === 'file_stream';
                
                // Only switch tabs if we're not already on the target tab, or if it's not a streaming notification
                if (currentActiveTab !== targetTab || !isStreamingNotification) {
                    // Try the standard tab switching first
                    try {
                        window.switchTab(targetTab);
                        console.log(`Tab switched successfully to ${targetTab} using window.switchTab`);
                    } catch (err) {
                        console.error(`Error switching tab to ${targetTab} with window.switchTab:`, err);
                        
                        // Try direct DOM manipulation as fallback
                        try {
                            const tabButtons = document.querySelectorAll('.tab-button');
                            const tabPanes = document.querySelectorAll('.tab-pane');
                            
                            // Find the right tab using the mapped target
                            const targetButton = document.querySelector(`.tab-button[data-tab="${targetTab}"]`);
                            const targetPane = document.getElementById(targetTab);
                            
                            if (targetButton && targetPane) {
                                // Remove active class from all tabs
                                tabButtons.forEach(btn => btn.classList.remove('active'));
                                tabPanes.forEach(pane => pane.classList.remove('active'));
                                
                                // Set active class on the target tab
                                targetButton.classList.add('active');
                                targetPane.classList.add('active');
                                console.log(`Tab switched successfully to ${targetTab} using direct DOM manipulation`);
                            } else {
                                console.error(`Could not find tab elements for ${targetTab} (original: ${data.notification_type})`);
                            }
                        } catch (domErr) {
                            console.error('Error switching tab with direct DOM manipulation:', domErr);
                        }
                    }
                } else {
                    console.log(`Already on ${targetTab} tab during streaming, skipping tab switch`);
                }
                } // end of allowedTabSwitches else block

                // Load the content for that tab if we have a project ID
                // Load the appropriate content based on notification type
                if (window.ArtifactsLoader && currentProjectId) {
                    // Special handling for file streaming
                    if (data.notification_type === 'file_stream' && data.file_type === 'prd') {
                        if (data.content_chunk !== undefined) {
                            let projectIdForStreaming = currentProjectId || extractProjectIdFromPath();
                            if (!projectIdForStreaming) {
                                throw new Error('No project ID found in path. Expected format: /chat/project/{id}/');
                            }
                            if (projectIdForStreaming) {
                                window.ArtifactsLoader.streamDocumentContent(
                                    data.content_chunk, 
                                    data.is_complete || false, 
                                    projectIdForStreaming,
                                    'prd',
                                    data.prd_name || 'Main PRD',
                                );
                            } else {
                                console.error('PRD stream: No project ID available for streaming!');
                            }
                        } else {
                            console.error('PRD stream notification missing content_chunk!');
                        }
                    } else if (data.notification_type === 'file_stream' && data.file_type === 'implementation') {
                        if (data.content_chunk !== undefined) {
                            let projectIdForStreaming = currentProjectId || extractProjectIdFromPath();
                            if (!projectIdForStreaming) {
                                throw new Error('No project ID found in path. Expected format: /chat/project/{id}/');
                            }
                            if (projectIdForStreaming) {
                                window.ArtifactsLoader.streamDocumentContent(
                                    data.content_chunk,
                                    data.is_complete || false,
                                    projectIdForStreaming,
                                    'implementation',
                                    'Implementation Plan',
                                );
                            }
                        }
                    } else if (data.notification_type === 'file_stream' && data.file_type) {
                        // Generic handler for all other file types
                        if (data.content_chunk !== undefined) {
                            let projectIdForStreaming = currentProjectId || extractProjectIdFromPath();
                            if (!projectIdForStreaming) {
                                throw new Error('No project ID found in path. Expected format: /chat/project/{id}/');
                            }
                            if (projectIdForStreaming) {
                                window.ArtifactsLoader.streamDocumentContent(
                                    data.content_chunk,
                                    data.is_complete || false,
                                    projectIdForStreaming,
                                    data.file_type,
                                    data.file_name || `${data.file_type} Document`,
                                );
                            }
                        }
                    } else {
                        const loaderMap = {
                            'features': 'loadFeatures',
                            'personas': 'loadPersonas',
                            'prd': 'loadFileBrowser',
                            'implementation': 'loadFileBrowser',
                            'design': 'loadDesignSchema',
                            'tickets': 'loadTickets',
                            'checklist': 'loadChecklist'
                        };
                        
                        const loaderMethod = loaderMap[data.notification_type];
                        if (loaderMethod && typeof window.ArtifactsLoader[loaderMethod] === 'function') {
                            console.log(`Calling ArtifactsLoader.${loaderMethod}(${currentProjectId})`);
                            
                            // Normal loading for all notifications
                            // PRD and Implementation now use streaming and handle their own display
                            window.ArtifactsLoader[loaderMethod](currentProjectId);
                        } else if (data.notification_type === 'app_url') {
                            // Handle app_url notification - open app in artifacts panel
                            console.log(`Opening app in artifacts panel: ${data.app_url}`);
                            if (window.ArtifactsLoader && typeof window.ArtifactsLoader.openAppInArtifacts === 'function') {
                                window.ArtifactsLoader.openAppInArtifacts(data.app_url, data.workspace_id, data.port);
                            } else {
                                console.error('ArtifactsLoader.openAppInArtifacts not available!');
                            }
                        } else if (data.notification_type === 'command_output' ||
                                  data.notification_type === 'execute_command' ||
                                  data.notification_type === 'start_server' ||
                                  data.notification_type === 'implement_ticket') {
                            // These notification types don't have corresponding tabs/loaders
                            console.log(`Notification type '${data.notification_type}' doesn't require tab loading`);
                        } else {
                            console.log(`No loader method found for notification type: ${data.notification_type}`);
                        }
                    }
                }
            } else {
                console.error(`switchTab not available or no notification_type provided!`);
            }
            console.log('==========================================\n\n');
            return;
        }
        
        if (!chunk) {
            // This is just a typing indicator
            if (activeTrail) return;
            const typingIndicator = document.querySelector('.typing-indicator');
            if (!typingIndicator) {
                const indicator = document.createElement('div');
                indicator.className = 'typing-indicator';
                indicator.innerHTML =
                    '<span class="typing-indicator-label">Thinking</span>' +
                    '<span class="typing-indicator-dot"></span>' +
                    '<span class="typing-indicator-dot"></span>' +
                    '<span class="typing-indicator-dot"></span>';
                messageContainer.appendChild(indicator);
                scrollToBottom();
            }
            return;
        }
        
        // Check for function call mentions in text
        checkForFunctionCall(chunk);
        
        // Use the tracked streaming element for the current response.
        // If we don't have one yet, create a new assistant message.
        if (!currentStreamingEl) {
            // Remove typing indicator if present
            const typingIndicator = document.querySelector('.typing-indicator');
            if (typingIndicator) typingIndicator.remove();
            // Completed actions stay ABOVE the response they produced.
            finishWorkPhase();
            addMessageToChat('assistant', chunk);
            currentStreamingEl = getLastAssistantMessage();
        } else {
            // Accumulate raw content and render via marked
            const existingContent = currentStreamingEl.querySelector('.message-content');
            const raw = (existingContent.getAttribute('data-raw-content') || '') + chunk;
            existingContent.setAttribute('data-raw-content', raw);

            // Throttled markdown render — at most every 80ms
            if (!existingContent._markdownTimer) {
                existingContent._markdownTimer = setTimeout(() => {
                    existingContent._markdownTimer = null;
                    const latest = existingContent.getAttribute('data-raw-content') || '';
                    existingContent.innerHTML = marked.parse(latest);
                    scrollToBottom();
                }, 80);
            }
        }

        scrollToBottom();
    }
    
    // ------------------------------------------------------------------
    // Orchestrator UI
    // ------------------------------------------------------------------

    function handleOrchestratorNotification(data) {
        const subType = data.notification_type.replace('orchestrator_', '');

        // Always remove typing indicator when orchestrator content arrives
        const typingIndicator = document.querySelector('.typing-indicator');
        if (typingIndicator) {
            typingIndicator.remove();
        }

        switch (subType) {
            case 'text':
                // Normal text from orchestrator — render as assistant message
                // Remove tool activity indicator when text starts arriving
                const toolIndicator = document.querySelector('.tool-activity-indicator');
                if (toolIndicator) toolIndicator.remove();
                if (data.chunk) {
                    // Use a dedicated class to track the active streaming bubble
                    // so tool indicators or other elements don't break appending
                    let existing = document.querySelector('.orchestrator-streaming');
                    if (existing) {
                        const el = existing.querySelector('.message-content');
                        const raw = (el.getAttribute('data-raw-content') || '') + data.chunk;
                        el.setAttribute('data-raw-content', raw);
                        el.innerHTML = marked.parse(raw);
                        el._plainTail = null;
                    } else {
                        addMessageToChat('assistant', data.chunk);
                        // Mark the newly created bubble as the active streaming target
                        // Messages live inside .message-container, not #messages
                        const last = getLastAssistantMessage();
                        if (last) last.classList.add('orchestrator-streaming');
                    }
                    scrollToBottom();
                }
                break;

            case 'question':
                // Agent asking user a question — render inline in the chat flow
                {
                    const question = data.chunk || data.content || '';
                    const options = data.options || [];
                    const context = data.context || '';

                    // Build question text with bullet-formatted options
                    let questionText = '';
                    if (context) questionText += context + '\n\n';
                    questionText += question;
                    if (options.length > 0) {
                        questionText += '\n\n';
                        options.forEach(opt => {
                            questionText += `- ${opt}\n`;
                        });
                    }

                    // Find existing streaming bubble or create a new one
                    const streamingEl = document.querySelector('.orchestrator-streaming .message-content');
                    if (streamingEl) {
                        // Append to existing streamed message
                        const raw = (streamingEl.getAttribute('data-raw-content') || '') + '\n\n' + questionText;
                        streamingEl.setAttribute('data-raw-content', raw);
                        streamingEl.innerHTML = marked.parse(raw);
                    } else {
                        addMessageToChat('assistant', questionText);
                    }
                    scrollToBottom();
                }
                break;

            case 'status_update':
                // Pipeline status update
                renderPipelineStatus(data.payload || data.content || {});
                break;

            case 'tool_activity':
                // Show tool activity indicator (e.g., "Searching knowledge base...")
                showToolActivity(data.tool_label || data.tool_name || 'Working');
                break;


            default:
                // Fallback — treat as plain text
                if (data.chunk) {
                    addMessageToChat('assistant', data.chunk);
                    scrollToBottom();
                }
        }
    }

    /**
     * Show a tool activity indicator below the chat (replaces typing indicator).
     */
    function showToolActivity(label) {
        // Server-pushed tool activity joins the same trail — otherwise two different
        // progress widgets stack up on screen saying the same thing.
        const typing = document.querySelector('.typing-indicator');
        if (typing) typing.remove();
        const stale = document.querySelector('.tool-activity-indicator');
        if (stale) stale.remove();
        trailStep({ detail: label, icon: 'fa-bolt', color: '#a78bfa' });
    }

    /**
     * The header's last button is a chevron (collapse) normally, and an × (dismiss the
     * full-screen takeover) while expanded — a chevron there reads as "fold away", which
     * is not what you want from a full-screen page.
     */
    function syncPreviewChrome(card) {
        const full = card.classList.contains('is-full');
        const cards = Array.from(messageContainer.querySelectorAll('.page-preview-card'));
        const index = cards.indexOf(card);
        const position = card.querySelector('.page-preview-position');
        if (position) position.textContent = `${index + 1} of ${cards.length} · ${cards.length - index - 1} more`;
        const previous = card.querySelector('[data-pv="previous"]');
        const next = card.querySelector('[data-pv="next"]');
        if (previous) previous.disabled = index <= 0;
        if (next) next.disabled = index >= cards.length - 1;
        const toggle = card.querySelector('[data-pv="toggle"]');
        const expand = card.querySelector('[data-pv="expand"]');
        if (toggle) {
            toggle.innerHTML = full
                ? '<i class="fas fa-xmark"></i>'
                : '<i class="fas fa-chevron-down"></i>';
            toggle.title = full ? 'Close full screen' : (card.classList.contains('is-collapsed') ? 'Expand' : 'Collapse');
        }
        if (expand) {
            expand.innerHTML = full
                ? '<i class="fas fa-down-left-and-up-right-to-center"></i>'
                : '<i class="fas fa-up-right-and-down-left-from-center"></i>';
            expand.title = full ? 'Exit full screen' : 'Full screen';
        }
    }

    /**
     * A real, rendered preview of a page — inline, expandable, in the transcript.
     *
     * A wireframe tells you the shape; this tells you what it will FEEL like, which is
     * what a client actually reacts to. The HTML is a saved project document, so the
     * ticket can reference the exact thing that was approved.
     */
    function renderChatArtifact(artifact, opts) {
        if (!artifact.kind || artifact.fileType === 'page_preview') return renderPagePreview(artifact.id, artifact.name, opts);
        window.ChatArtifacts?.render(messageContainer, artifact, currentProjectId || extractProjectIdFromPath(), opts);
        if (!opts?.replay) {
            const pid = currentProjectId || extractProjectIdFromPath();
            if (artifact.kind === 'document') window.ArtifactsLoader?.loadFileBrowser?.(pid);
            else window.ArtifactsLoader?.loadChecklist?.(pid);
            scrollToBottom();
        }
    }

    function openPreviewFull(target) {
        messageContainer.querySelectorAll('.page-preview-card.is-full').forEach(c => {
            if (c === target) return;
            c.classList.remove('is-full');
            syncPreviewChrome(c);
        });
        target.classList.remove('is-collapsed');
        target.classList.add('is-full');
        syncPreviewChrome(target);
    }

    // A screen's button names another screen: open that one. Matches the full name,
    // then the part after the last " · ", ignoring case; the newest screen wins.
    window.addEventListener('message', (e) => {
        const cards = Array.from(messageContainer.querySelectorAll('.page-preview-card'));
        const from = e.data && cards.find(c => c.querySelector('iframe')?.contentWindow === e.source);
        if (!from) return;
        if (e.data.lfgScreenEscape) {
            if (from.classList.contains('is-full')) { from.classList.remove('is-full'); syncPreviewChrome(from); }
            return;
        }
        const name = typeof e.data.lfgScreen === 'string' ? e.data.lfgScreen.trim().toLowerCase() : '';
        if (!name) return;
        const full = c => String(c.title || '').trim().toLowerCase();
        const short = c => full(c).split(' · ').pop();
        const target = [...cards].reverse().find(c => full(c) === name)
            || [...cards].reverse().find(c => short(c) === name || short(c).replace(/^\d+\.\s*/, '') === name);
        if (target && target !== from) openPreviewFull(target);
        else if (!target && typeof window.showToast === 'function') window.showToast('That screen isn\'t in this conversation', 'info');
    });

    function renderPagePreview(fileId, fileName, opts) {
        if (!fileId) return;
        const card = document.createElement('div');
        card.className = 'page-preview-card';
        card.dataset.previewId = fileId;
        card.innerHTML = `
            <div class="page-preview-head">
                <i class="fas fa-window-maximize"></i>
                <span class="page-preview-name"></span>
                <span class="page-preview-navigation">
                  <button class="page-preview-btn" data-pv="previous" aria-label="Previous preview">←</button>
                  <span class="page-preview-position" aria-live="polite"></span>
                  <button class="page-preview-btn" data-pv="next" aria-label="Next preview">→</button>
                </span>
                <button class="page-preview-btn" data-pv="expand" title="Full screen"><i class="fas fa-up-right-and-down-left-from-center"></i></button>
                <button class="page-preview-btn" data-pv="open" title="Open in a new tab"><i class="fas fa-arrow-up-right-from-square"></i></button>
                <button class="page-preview-btn" data-pv="toggle" title="Collapse"><i class="fas fa-chevron-down"></i></button>
            </div>
            <div class="page-preview-body">
                <div class="page-preview-loading">Rendering preview…</div>
            </div>`;
        card.querySelector('.page-preview-name').textContent = fileName || 'Page preview';
        // In the conversation a screen is a small thumbnail; screens made one after
        // another share one row. Clicking a thumbnail opens it full screen, where ← →
        // and the screen's own linked buttons move between them.
        const shortName = document.createElement('span');
        shortName.className = 'page-preview-short';
        shortName.textContent = String(fileName || 'Page preview').split(' · ').pop();
        card.title = fileName || 'Page preview';
        card.querySelector('.page-preview-name').after(shortName);
        let strip = messageContainer.lastElementChild;
        if (!strip || !strip.classList.contains('page-preview-strip')) {
            strip = document.createElement('div');
            strip.className = 'page-preview-strip';
            messageContainer.appendChild(strip);
        }
        strip.appendChild(card);
        messageContainer.querySelectorAll('.page-preview-card.is-full').forEach(syncPreviewChrome);
        scrollToBottom();
        // Say where it went. The card scrolls away with the conversation, but the page
        // is a saved document — people should know to look in Docs for it later.
        if (!opts || !opts.replay) {
            if (typeof window.showToast === 'function') window.showToast('Preview saved to Docs', 'success');
        }

        const body = card.querySelector('.page-preview-body');
        const projectId = window.currentProjectId || extractProjectIdFromPath();
        fetch('/projects/' + projectId + '/api/files/' + fileId + '/content')
            .then((r) => r.json())
            .then((j) => {
                const html = (j && j.content) || '';
                if (!html.trim()) { body.innerHTML = '<div class="page-preview-loading">This preview is empty.</div>'; return; }
                const metadata = new DOMParser().parseFromString(html, 'text/html');
                const fidelity = metadata.querySelector('meta[name="lfg-design-fidelity"]')?.content;
                const captured = fidelity === 'captured-layout';
                const label = document.createElement('div');
                label.className = 'page-preview-fidelity';
                label.textContent = captured ? 'Captured app layout · sample feature · navigation is a static reference' : fidelity === 'source-based' ? 'Source-based design · sample data · not verified against the running app' : 'Approximate mockup · app layout not verified';
                card.querySelector('.page-preview-head').after(label);
                const frame = document.createElement('iframe');
                window.DesignPreview.configure(frame, html);
                frame.title = fileName || 'Design preview';
                frame.classList.add('page-preview-desktop');
                if (captured) frame.classList.add('page-preview-captured');
                frame.setAttribute('loading', 'lazy');
                body.innerHTML = '';
                body.appendChild(frame);
                // Keep desktop navigation intact inside a narrow chat column.
                const resize = new ResizeObserver(() => {
                    if (card.classList.contains('is-full')) {
                        body.style.height = '';
                        if (captured) body.style.setProperty('--preview-scale', String(Math.min(body.clientWidth / 1440, body.clientHeight / 900)));
                        return;
                    }
                    const scale = Math.min(1, body.clientWidth / 1440);
                    body.style.setProperty('--preview-scale', String(scale));
                    body.style.height = (900 * scale) + 'px';
                });
                resize.observe(body);
                card.dataset.html = html;
            })
            .catch(() => { body.innerHTML = '<div class="page-preview-loading">Could not load this preview.</div>'; });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && card.classList.contains('is-full')) {
                card.classList.remove('is-full');
                syncPreviewChrome(card);
            }
        });

        card.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-pv]');
            if (!btn) {
                if (!card.classList.contains('is-full')) openPreviewFull(card);
                return;
            }
            const act = btn.getAttribute('data-pv');
            if (act === 'previous' || act === 'next') {
                const cards = Array.from(messageContainer.querySelectorAll('.page-preview-card'));
                const target = cards[cards.indexOf(card) + (act === 'next' ? 1 : -1)];
                if (target) {
                    openPreviewFull(target);
                    target.querySelector(`[data-pv="${act}"]`).focus();
                }
            } else if (act === 'toggle') {
                // Full screen: this button MEANS "dismiss" — leave the takeover, don't
                // fold the card away underneath it.
                if (card.classList.contains('is-full')) {
                    card.classList.remove('is-full');
                    syncPreviewChrome(card);
                    return;
                }
                const collapsed = card.classList.toggle('is-collapsed');
                btn.title = collapsed ? 'Expand' : 'Collapse';
            } else if (act === 'expand') {
                card.classList.toggle('is-full');
                syncPreviewChrome(card);
            } else if (act === 'open') {
                window.DesignPreview.open(card.dataset.html || '');
            }
        });
        return card;
    }

    /**
     * Render a question card inline in the chat.
     * The user can click an option or type a free-form answer.
     */
    function renderQuestionCard({ question, options, context, ticketExecutionId }) {
        const card = document.createElement('div');
        card.className = 'orchestrator-question-card';

        let html = '';
        if (context) {
            html += `<div class="oq-context">${context}</div>`;
        }
        html += `<div class="oq-question">${marked.parse(question)}</div>`;

        if (options && options.length > 0) {
            html += '<div class="oq-options">';
            options.forEach(opt => {
                html += `<button class="oq-option-btn" data-option="${opt.replace(/"/g, '&quot;')}">${opt}</button>`;
            });
            html += '</div>';
        }

        card.innerHTML = html;

        // Wire option buttons to send the answer
        card.querySelectorAll('.oq-option-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const answer = btn.getAttribute('data-option');
                // Put the answer in the chat input and send
                chatInput.value = answer;
                chatForm.dispatchEvent(new Event('submit'));
                // Disable the card after selection
                card.classList.add('oq-answered');
                card.querySelectorAll('.oq-option-btn').forEach(b => b.disabled = true);
                btn.classList.add('oq-selected');
            });
        });

        // Insert into chat
        const wrapper = document.createElement('div');
        wrapper.className = 'message assistant orchestrator-msg';
        wrapper.appendChild(card);
        messageContainer.appendChild(wrapper);
        scrollToBottom();
    }

    /**
     * Render or update the pipeline status card in the chat.
     */
    function renderPipelineStatus(status) {
        // Remove any existing pipeline card to update it
        const existing = document.querySelector('.orchestrator-pipeline-card');
        if (existing) existing.remove();

        const tickets = status.tickets || [];
        if (tickets.length === 0) return;

        const card = document.createElement('div');
        card.className = 'orchestrator-pipeline-card';

        const statusIcons = {
            queued: '<span class="op-icon op-queued"><i class="fas fa-clock"></i></span>',
            ready: '<span class="op-icon op-ready"><i class="fas fa-circle"></i></span>',
            running: '<span class="op-icon op-running"><i class="fas fa-spinner fa-spin"></i></span>',
            blocked: '<span class="op-icon op-blocked"><i class="fas fa-exclamation-triangle"></i></span>',
            completed: '<span class="op-icon op-completed"><i class="fas fa-check-circle"></i></span>',
            failed: '<span class="op-icon op-failed"><i class="fas fa-times-circle"></i></span>',
            cancelled: '<span class="op-icon op-cancelled"><i class="fas fa-ban"></i></span>',
            skipped: '<span class="op-icon op-skipped"><i class="fas fa-forward"></i></span>',
        };

        let html = '<div class="op-header">Pipeline Status</div>';
        html += `<div class="op-summary">${status.completed || 0}/${status.total_tickets || tickets.length} completed</div>`;
        html += '<div class="op-tickets">';
        tickets.forEach(t => {
            const icon = statusIcons[t.status] || statusIcons.queued;
            const blockedInfo = t.blocked_reason ? ` <span class="op-blocked-reason">${t.blocked_reason}</span>` : '';
            html += `<div class="op-ticket op-ticket-${t.status}">
                ${icon}
                <span class="op-title">${t.title}</span>
                ${blockedInfo}
            </div>`;
        });
        html += '</div>';

        card.innerHTML = html;

        const wrapper = document.createElement('div');
        wrapper.className = 'message assistant orchestrator-msg';
        wrapper.appendChild(card);
        messageContainer.appendChild(wrapper);
        scrollToBottom();
    }

    // Function to create message container if it doesn't exist
    function createMessageContainer() {
        const container = document.createElement('div');
        container.className = 'message-container';
        chatMessages.appendChild(container);
        return container;
    }
    
    // Function to create send button if it doesn't exist
    function createSendButton() {
        const btn = document.createElement('button');
        btn.id = 'send-btn';
        btn.type = 'submit';
        btn.className = 'action-btn';
        btn.innerHTML = '<i class="fas fa-paper-plane"></i>';
        btn.title = 'Send message';
        
        const inputActions = document.querySelector('.input-actions');
        if (inputActions) {
            inputActions.appendChild(btn);
        } else {
            chatForm.appendChild(btn);
        }
        return btn;
    }
    
    function renderChatQueue(items) {
        let tray = document.getElementById('chat-followup-queue');
        if (!tray) {
            tray = document.createElement('div');
            tray.id = 'chat-followup-queue';
            tray.setAttribute('aria-label', 'Queued messages');
            chatForm.prepend(tray);
        }
        tray.replaceChildren();
        tray.hidden = !items.length;
        for (const [index,item] of items.entries()) {
            const row = document.createElement('div'); row.className = 'chat-queued-message';
            const copy = document.createElement('div'); copy.className = 'chat-queued-copy';
            const label = document.createElement('small'); label.textContent = index===0 ? 'Up next' : 'Queued';
            const text = document.createElement('span');
            text.textContent = item.message || (item.files || []).map(f=>f.name).join(', ');
            text.title = text.textContent;
            copy.append(label,text);
            if (item.files?.length) {const files=document.createElement('small');files.textContent=item.files.length+' attachment'+(item.files.length===1?'':'s');copy.append(files);}
            const steer = document.createElement('button');steer.type='button';steer.textContent=item.steering?'Steering…':'Steer now';steer.disabled=!!item.steering;steer.title='Stop the current response and send this message next';
            steer.onclick=()=>{if(socket?.readyState===WebSocket.OPEN){socket.send(JSON.stringify({type:'queue_steer',id:item.id}));steer.disabled=true;steer.textContent='Steering…';}};
            const remove = document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Remove queued message');
            remove.onclick=()=>{if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify({type:'queue_remove',id:item.id}));};
            row.append(copy,steer,remove);tray.append(row);
        }
    }
    window.addEventListener('chat-conversation-changed',()=>renderChatQueue([]));

    // Function to create and show stop button
    // The assistant is mid-turn. While this is true the working indicator is
    // PERSISTENT: individual tool notifications update its text but must not
    // remove it, otherwise the pill blinks out between every tool call.
    let turnActive = false;

    function showStopButton(showActivity = true) {
        turnActive = true;
        document.querySelector('.typing-indicator')?.remove();
        if (showActivity && !activeTrail) trailStep({ detail: 'Checking…', icon: 'fa-magnifying-glass' });
        // Clear any pending transition
        if (buttonTransitionTimeout) {
            clearTimeout(buttonTransitionTimeout);
            buttonTransitionTimeout = null;
        }
        
        currentButtonState = ButtonState.TRANSITIONING;
        
        // Create stop button if it doesn't exist
        if (!stopBtn) {
            stopBtn = document.createElement('button');
            stopBtn.id = 'stop-btn';
            stopBtn.type = 'button';
            stopBtn.className = 'action-btn';
            stopBtn.innerHTML = '<i class="fas fa-stop"></i>';
            stopBtn.title = 'Stop generating';
            
            // Add event listener to stop button
            stopBtn.addEventListener('click', stopGeneration);
        }
        
        // Reused buttons may have been hidden by a previous fallback/reset.
        stopBtn.style.display = '';
        stopBtn.disabled = false;
        stopBtn.setAttribute('aria-label', 'Stop generating');
        const inputActions = document.querySelector('.input-actions');
        (inputActions || chatForm).appendChild(stopBtn);
        if (!sendBtn.parentElement) (inputActions || chatForm).appendChild(sendBtn);
        sendBtn.style.display = '';
        sendBtn.disabled = false;
        sendBtn.title = 'Queue message';
        sendBtn.setAttribute('aria-label', 'Queue message');
        chatInput.placeholder = 'Add a follow-up while the agent works…';
        isStreaming = true;
        window.__isAgentStreaming__ = true;
        currentButtonState = ButtonState.STOP;
        

    }
    
    // Function to hide stop button and show send button
    function hideStopButton() {
        messageContainer.querySelectorAll('.message[data-streaming="true"]').forEach(finishMessageDisplay);
        turnActive = false;
        isStreaming = false;
        window.__isAgentStreaming__ = false;
        // Check if we're already in the process of transitioning
        if (currentButtonState === ButtonState.TRANSITIONING) {
            console.log('Button transition in progress, skipping hideStopButton');
            return;
        }
        
        // If already showing send button, nothing to do
        if (currentButtonState === ButtonState.SEND) {
            console.log('Send button already visible');
            return;
        }
        
        // Clear any pending transition
        if (buttonTransitionTimeout) {
            clearTimeout(buttonTransitionTimeout);
            buttonTransitionTimeout = null;
        }
        
        currentButtonState = ButtonState.TRANSITIONING;
        
        sendBtn.style.display = '';
        const inputActions = document.querySelector('.input-actions');
        
        if (stopBtn) {
            if (inputActions && stopBtn.parentElement === inputActions) {
                // If stop button is in input actions, replace it with send button
                stopBtn.remove();
                if (!sendBtn.parentElement) inputActions.appendChild(sendBtn);
            } else {
                stopBtn.style.display = 'none';
                sendBtn.style.display = 'block';
            }
        }
        
        isStreaming = false;
        window.__isAgentStreaming__ = false;
        currentButtonState = ButtonState.SEND;
        sendBtn.title = 'Send message';
        sendBtn.setAttribute('aria-label', 'Send message');
        chatInput.placeholder = 'Type your message here…';
    }
    
    // Function to reset streaming state completely
    function resetStreamingState() {
        console.log('Resetting streaming state');

        // A dropped socket ends the turn as far as this tab is concerned — clear
        // the flag first so the working pill can actually be removed below,
        // instead of being stranded on screen forever.
        turnActive = false;
        finalizeTrail('Interrupted — connection or stream ended');
        removeFunctionCallIndicator(true, true);

        // Reset flags
        isStreaming = false;
        window.__isAgentStreaming__ = false;
        stopRequested = false;
        
        // Clear button transition timeout
        if (buttonTransitionTimeout) {
            clearTimeout(buttonTransitionTimeout);
            buttonTransitionTimeout = null;
        }
        
        // Force button state to SEND
        currentButtonState = ButtonState.SEND;
        
        // Remove typing indicator if exists
        const typingIndicator = document.querySelector('.typing-indicator');
        if (typingIndicator) {
            typingIndicator.remove();
        }
        
        // Force send button to be shown
        sendBtn.style.display = '';
        const inputActions = document.querySelector('.input-actions');
        if (stopBtn && inputActions && stopBtn.parentElement === inputActions) {
            // If stop button is in input actions, replace it with send button
            try {
                stopBtn.remove();
                if (!sendBtn.parentElement) inputActions.appendChild(sendBtn);
            } catch (e) {
                console.warn('Error replacing stop button:', e);
                // Fallback: ensure send button is visible
                if (!inputActions.contains(sendBtn)) {
                    inputActions.appendChild(sendBtn);
                }
            }
        } else if (stopBtn) {
            stopBtn.style.display = 'none';
            sendBtn.style.display = 'block';
        }
        
        // Re-enable chat input
        const chatInput = document.getElementById('chat-input');
        if (chatInput) {
            chatInput.disabled = false;
        }
        
        // Clear any active generation task reference
        if (window.activeStreamingTimeout) {
            clearTimeout(window.activeStreamingTimeout);
            window.activeStreamingTimeout = null;
        }
    }
    
    // Function to stop the generation
    function stopGeneration() {
        window.dispatchEvent(new Event('chat-voice-stop'));
        if (socket && socket.readyState === WebSocket.OPEN && !stopRequested) {
            // Set flag to indicate stop has been requested
            stopRequested = true;
            
            const stopMessage = {
                type: 'stop_generation',
                conversation_id: currentConversationId,
                project_id: currentProjectId
            };
            socket.send(JSON.stringify(stopMessage));
            console.log('Stop generation message sent');
            
            // Remove typing indicator if it exists
            const typingIndicator = document.querySelector('.typing-indicator');
            if (typingIndicator) {
                typingIndicator.remove();
            }
            // Clear the persistent working indicator on stop.
            finalizeTrail('Stopped');
            removeFunctionCallIndicator(false, true);

            // Add a note that generation was stopped
            const assistantMessage = currentStreamingEl || getLastAssistantMessage();
            if (assistantMessage) {
                const contentDiv = assistantMessage.querySelector('.message-content');
                const currentContent = contentDiv.getAttribute('data-raw-content') || '';
                const newContent = currentContent + '\n\n*Generation stopped by user*';
                
                contentDiv.setAttribute('data-raw-content', newContent);
                contentDiv.innerHTML = marked.parse(newContent);
            } else {
                // If there's no assistant message yet, create one with the stopped message
                addMessageToChat('system', '*Generation stopped by user*');
            }
            
            // Reset UI - enable input and restore send button
            chatInput.disabled = false;
            hideStopButton();
        }
    }
    
    // Function to send message using WebSocket
    let composerSubmission = Promise.resolve();
    function restoreUnsentMessage(message, attachments) {
        chatInput.value = [message, chatInput.value].filter(Boolean).join('\n\n');
        absorbFileReferences();
        const box = document.getElementById('chat-input-box');
        let tray = box.querySelector('.input-file-attachments');
        if (attachments.length && !tray) {tray=document.createElement('div');tray.className='input-file-attachments';box.prepend(tray);}
        for (const entry of attachments) {
            window.attachedFiles.push(entry);
            if (!entry.chip) {
                entry.chip=document.createElement('div');entry.chip.className='input-file-attachment';
                const name=document.createElement('span');name.textContent=entry.name;
                const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Remove '+entry.name);
                remove.onclick=()=>{window.attachedFiles=window.attachedFiles.filter(a=>a!==entry);entry.chip.remove();window.syncPrimaryAttachedFile?.();};
                entry.chip.append(name,remove);
            }
            tray.append(entry.chip);
        }
        window.syncPrimaryAttachedFile?.();
    }
    async function sendMessage(message) {
        message = takeMentionReferences(message);
        const attachments = (window.attachedFiles || []).slice();
        if (!message && !attachments.length) return;
        // Detach this submission immediately so a second follow-up cannot reuse
        // its files, and uploads added during the wait stay in the composer.
        window.attachedFiles = [];
        window.syncPrimaryAttachedFile?.();
        document.querySelector('.input-file-attachments')?.remove();
        const previousSubmission = composerSubmission;
        let releaseSubmission;
        composerSubmission = new Promise(resolve=>{releaseSubmission=resolve;});
        const scope = currentConversationId;
        const navigationVersion = conversationLoadVersion;
        const project = currentProjectId;
        const mentions = {files:window.mentionedFiles, tickets:window.mentionedTickets};
        window.mentionedFiles = {}; window.mentionedTickets = {};
        await previousSubmission;
        try {
        await Promise.allSettled(attachments.filter(a=>a.uploadPromise).map(a=>a.uploadPromise));
        const failed = attachments.filter(a=>!a.id);
        if (failed.length || navigationVersion !== conversationLoadVersion || scope !== currentConversationId && scope !== null || project !== currentProjectId) {
            // Don't silently drop an attachment or send it into a different chat.
            restoreUnsentMessage(message, attachments);
            alert(failed.length ? 'An attachment could not upload. Please retry before sending.' : 'The chat changed before this message was sent. Your draft has been restored.');
            return false;
        }
        const filesData = attachments.map(a=>({id:a.id,name:a.name,type:a.type,size:a.size}));
        attachments.forEach(a=>a.releasePreview?.());
        sendMessageToServer(message,filesData,{renderOnStart:true,mentions});
        } finally { releaseSubmission(); }
    }

    // Voice may be started before the initial socket handshake finishes.
    function ensureVoiceChatConnected({signal, timeoutMs = 10000} = {}) {
        if (signal?.aborted) return Promise.resolve(false);
        if (socket?.readyState === WebSocket.OPEN) return Promise.resolve(true);
        return new Promise(resolve => {
            let timer;
            let pendingSocket;
            const finish = connected => {
                clearTimeout(timer);
                signal?.removeEventListener('abort', aborted);
                pendingSocket?.removeEventListener('open', opened);
                pendingSocket?.removeEventListener('close', closed);
                pendingSocket?.removeEventListener('error', closed);
                resolve(connected);
            };
            const opened = () => finish(pendingSocket === socket && socket.readyState === WebSocket.OPEN);
            const closed = () => finish(false);
            const aborted = () => finish(false);
            try {
                connectWebSocket();
                pendingSocket = socket;
                if (!pendingSocket) return finish(false);
                pendingSocket.addEventListener('open', opened);
                pendingSocket.addEventListener('close', closed);
                pendingSocket.addEventListener('error', closed);
                signal?.addEventListener('abort', aborted, {once:true});
                timer = setTimeout(closed, timeoutMs);
            } catch (_) { finish(false); }
        });
    }

    window.chatVoice = {
        ensureConnected: ensureVoiceChatConnected,
        context() {
            return Array.from(document.querySelectorAll('#chat-messages .message')).slice(-6).map(message => ({
                role: message.classList.contains('assistant') ? 'assistant' : 'user',
                text: (message.querySelector('.message-content')?.getAttribute('data-raw-content') || message.querySelector('.message-content')?.textContent || '').slice(0,2500)
            })).filter(message => message.text);
        },
        status() {
            return {
                connected: !!socket && socket.readyState === WebSocket.OPEN,
                busy: isStreaming || turnActive,
                recording: !!dictation?.active
            };
        },
        lastReply() {
            const message = getLastAssistantMessage();
            if (!message || message.dataset.streaming === 'true') return '';
            return message.querySelector('.message-content')?.getAttribute('data-raw-content') || '';
        },
        ready: () => !!socket && socket.readyState === WebSocket.OPEN && !isStreaming && !turnActive,
        send(text) {
            if (!this.ready()) return false;
            voiceReplyText = '';
            sendMessageToServer(text, null, { voice: true, renderOnStart: true });
            return true;
        }
    };

    // Function to handle the actual WebSocket message sending
    function sendMessageToServer(message, filesData = null, opts = {}) {
        // Accept either an array of files (multi-attach) or a single object (legacy).
        const filesArr = Array.isArray(filesData) ? filesData.filter(Boolean) : (filesData ? [filesData] : []);
        const fileData = filesArr[0] || null; // primary — legacy single-file references below
        // A queued follow-up must not change the current response's UI.
        if (!opts.renderOnStart && !isStreaming && !document.querySelector('.typing-indicator')) {
            const typingIndicator = document.createElement('div');
            typingIndicator.className = 'typing-indicator';
            // Label + 3-dot pulse — pure dots were too subtle and users
            // assumed nothing was happening between send and first stream.
            typingIndicator.innerHTML =
                '<span class="typing-indicator-label">Thinking</span>' +
                '<span class="typing-indicator-dot"></span>' +
                '<span class="typing-indicator-dot"></span>' +
                '<span class="typing-indicator-dot"></span>';
            messageContainer.appendChild(typingIndicator);
            console.log('sendMessageToServer: Added typing indicator');
        }

        if (!isStreaming) scrollToBottom(true);

        // Disable input while waiting for response (if not already disabled)
        chatInput.disabled = false;

        // Show stop button since we're about to start streaming
        showStopButton(!opts.renderOnStart);
        
        // Get selected role from dropdown if it exists
        let userRole = 'default';
        const roleDropdown = document.getElementById('role-dropdown');
        if (roleDropdown) {
            userRole = roleDropdown.value;
            console.log('Selected role for API request:', userRole);
        }
        
        // Get turbo mode toggle state
        const turboModeToggle = document.getElementById('turbo-mode-toggle');
        const turboMode = turboModeToggle ? turboModeToggle.checked : false;
        
        // Agent-mode: when a file is attached, append a wire-only context
        // note so the LLM knows where the file lives in the sandbox. The user
        // bubble already shows the file chip (rendered from fileData) — this
        // note ONLY goes into the WS payload, not the on-screen text.
        // Catches BOTH upload paths (upload-on-attach and upload-on-send) by
        // hooking here right before the WS send instead of inside an upload
        // .then() that only the upload-on-send path takes.
        let outgoingMessage = message;
        if (window.__AGENT_MODE__ && filesArr.length) {
            const note = filesArr.length === 1
                ? `[Attached file: ${filesArr[0].name}` +
                  ` — available in the workspace at /root/data/${filesArr[0].name}` +
                  ` and downloadable from the Data Room.` +
                  ` Read it directly with pandas / openpyxl / etc.]`
                : `[Attached ${filesArr.length} files: ${filesArr.map((f) => f.name).join(', ')}` +
                  ` — each available in the workspace at /root/data/<name> and downloadable from the Data Room.` +
                  ` Read them directly with pandas / openpyxl / etc.]`;
            outgoingMessage = (message || "").trim() + (message ? "\n\n" : "") + note;
            console.log('[agent-mode] appended file-context note to WS payload for', filesArr.map((f) => f.name).join(', '));
        }

        // Prepare message data
        const messageData = {
            type: 'message',
            client_message_id: crypto.randomUUID(),
            display_message: message,
            render_on_start: !!opts.renderOnStart,
            message: outgoingMessage,
            conversation_id: currentConversationId,
            provider: currentProvider,
            project_id: currentProjectId,
            user_role: userRole,
            turbo_mode: turboMode,
            // Marks a dictated message so history can show the mic. Without it a voice
            // message is indistinguishable from typing once the page reloads.
            is_voice: !!opts.voice
        };
        
        // Add project_id if available
        if (currentProjectId) {
            messageData.project_id = currentProjectId;
        }
        
        // Add file data if provided. Send the full `files` array (backend prefers it) plus
        // the single `file` for backward compatibility.
        if (filesArr.length) {
            messageData.files = filesArr;
            messageData.file = fileData;
        }
        
        if (opts.mentions) {
            messageData.mentioned_files = opts.mentions.files;
            messageData.mentioned_tickets = Object.values(opts.mentions.tickets || {});
        }
        // Add mentioned files if any
        if (!opts.mentions && window.mentionedFiles && Object.keys(window.mentionedFiles).length > 0) {
            messageData.mentioned_files = window.mentionedFiles;
            // Clear mentioned files after adding to message
            window.mentionedFiles = {};
        }

        // Add mentioned tickets (@ticket:KEY) — the server injects each ticket's
        // context and switches the Preview to the first ticket's branch.
        if (!opts.mentions && window.mentionedTickets && Object.keys(window.mentionedTickets).length > 0) {
            messageData.mentioned_tickets = Object.values(window.mentionedTickets);
            window.mentionedTickets = {};
        }

        // Add current design canvas ID if available
        if (window.currentDesignCanvasId) {
            messageData.canvas_id = window.currentDesignCanvasId;
        }
        
        console.log('sendMessageToServer: Message data:', messageData);
        
        // Send via WebSocket if connected, otherwise queue
        if (isSocketConnected && socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(messageData));
        } else {
            console.log('WebSocket not connected, queueing message');
            messageQueue.push(messageData);

            // Try to reconnect
            if (!isSocketConnected) {
                connectWebSocket();
            }
        }
    }

    // Exposed for agents.js' silent auto-resend after a connector enables
    // mid-conversation. Bypasses addMessageToChat (don't render a new user
    // bubble — the original is already there) and bypasses the form path
    // (don't touch the input value). Pure WS send + typing indicator.
    // Send a VISIBLE chat message programmatically (renders the user bubble, does @preview
    // routing). Used by the preview panel's per-app "Fix" button.
    window.__sendChatMessage__ = function (message) {
        try { return sendMessage(message); } catch (_) {}
    };
    window.__sendChatMessageSilent__ = function (message) {
        if (!message || typeof message !== 'string') return;
        // Show typing indicator so the user knows something's happening
        if (!document.querySelector('.typing-indicator')) {
            const ti = document.createElement('div');
            ti.className = 'typing-indicator';
            ti.innerHTML =
                '<span class="typing-indicator-label">Thinking</span>' +
                '<span class="typing-indicator-dot"></span>' +
                '<span class="typing-indicator-dot"></span>' +
                '<span class="typing-indicator-dot"></span>';
            messageContainer.appendChild(ti);
            scrollToBottom(true);
        }
        showStopButton();
        chatInput.disabled = false;
        const payload = {
            type: 'message',
            message: message,
            conversation_id: currentConversationId,
            provider: currentProvider,
            project_id: currentProjectId,
        };
        if (isSocketConnected && socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(payload));
        } else {
            messageQueue.push(payload);
            if (!isSocketConnected) connectWebSocket();
        }
    };

    // Function to upload file to server via REST API
    async function uploadFileToServer(file, conversationId = null, messageId = null) {
        try {
            // Agent-mode short-circuit: the legacy /api/files/upload/ endpoint
            // (Django-era) doesn't exist in the Node app. For agents, route the
            // chat-input paperclip to the agent's Data Room upload endpoint so
            // the file is stored in S3 + visible in the Data Room tab.
            if (window.__AGENT_MODE__ && document.body.dataset.agentId) {
                const agentId = document.body.dataset.agentId;
                const uploadingToast = showFileNotification(`Uploading ${file.name} to Data Room...`, 'uploading');
                const dismissUploading = () => {
                    if (!uploadingToast) return;
                    uploadingToast.classList.remove('show');
                    setTimeout(() => uploadingToast.remove(), 300);
                };
                try {
                    const fd = new FormData();
                    fd.append('file', file);
                    const res = await fetch(`/api/agents/${agentId}/data`, {
                        method: 'POST',
                        body: fd,
                        credentials: 'same-origin',
                    });
                    if (!res.ok) {
                        const errText = await res.text().catch(() => '');
                        throw new Error(`Upload failed (${res.status}): ${errText.slice(0, 140)}`);
                    }
                    const data = await res.json();
                    const fileId = data.file?.id;
                    dismissUploading();
                    showFileNotification(`${file.name} uploaded to Data Room`, 'success');
                    return { id: fileId, file_name: data.file?.file_name ?? file.name };
                } catch (err) {
                    dismissUploading();
                    throw err;
                }
            }

            console.log('%c FILE UPLOAD - Starting file upload process', 'background: #3a9; color: white; font-weight: bold;');
            console.log('File to upload:', file);
            console.log('Conversation ID:', conversationId);
            console.log('Message ID:', messageId);

            // Validate that we have a conversation ID if required
            if (!conversationId) {
                console.warn('No conversation ID provided for file upload');
                showFileNotification(`File upload requires a conversation ID`, 'error');
                throw new Error('Conversation ID is required');
            }

            // Show uploading notification
            const notification = showFileNotification(`Uploading ${file.name}...`, 'uploading');

            const formData = new FormData();
            formData.append('file', file);
            formData.append('conversation_id', conversationId);
            if (messageId) {
                formData.append('message_id', messageId);
            }

            // Get CSRF token
            const csrfToken = getCsrfToken();
            console.log('CSRF Token obtained:', csrfToken ? 'Token exists' : 'No token found');

            // Log request details
            console.log('%c API REQUEST - About to send file upload request', 'background: #f50; color: white; font-weight: bold;');
            console.log('Endpoint:', '/api/files/upload/');
            console.log('Method:', 'POST');
            console.log('FormData contents:', {
                file: file.name,
                conversation_id: conversationId,
                message_id: messageId || 'Not provided'
            });

            // Add a timestamp to force cache busting
            const timestamp = new Date().getTime();
            const apiUrl = `/api/files/upload/?_=${timestamp}`;
            
            // Force this to be a visible network call by adding headers
            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    'X-CSRFToken': csrfToken,
                    'X-Requested-With': 'XMLHttpRequest',
                    'Cache-Control': 'no-cache, no-store, must-revalidate',
                    'Pragma': 'no-cache',
                    'Expires': '0'
                },
                body: formData,
                credentials: 'same-origin' // Include cookies
            });
            
            console.log('%c API RESPONSE - Received response from server', 'background: #0a5; color: white; font-weight: bold;');
            console.log('Response status:', response.status);
            console.log('Response OK:', response.ok);
            
            // Read the body ONCE as text; then try to parse as JSON. Avoids
            // the "body stream already read" error when an error response
            // isn't valid JSON and the fallback tries to .text() after .json().
            const rawBody = await response.text();
            let parsed = null;
            try { parsed = rawBody ? JSON.parse(rawBody) : null; } catch { /* leave null */ }

            if (!response.ok) {
                console.error('Upload failed with status:', response.status, 'body:', rawBody.slice(0, 300));
                throw new Error(parsed?.error || `Failed to upload file: ${response.status}`);
            }

            if (!parsed) {
                console.error('Failed to parse JSON response. Raw body:', rawBody.slice(0, 300));
                throw new Error('Invalid response format from server');
            }
            const data = parsed;
            console.log('%c SUCCESS - File uploaded successfully', 'background: #0c0; color: white; font-weight: bold;');
            console.log('Server response:', data);
            
            // Check for file_id in response
            if (!data.id) {
                console.error('Server response missing file_id:', data);
                throw new Error('Server did not return a file_id');
            }
            
            console.log('%c FILE ID - Obtained file ID from server', 'background: #00c; color: white; font-weight: bold;');
            console.log('File ID:', data.id);
            
            // Update notification to show success
            if (notification && notification.parentNode) {
                notification.className = 'file-notification success';
                notification.innerHTML = `
                    <i class="fas fa-check-circle"></i>
                    <span>File ${file.name} uploaded successfully (ID: ${data.id})</span>
                `;
                
                // Remove after a delay
                setTimeout(() => {
                    if (notification.parentNode) {
                        notification.classList.remove('show');
                        setTimeout(() => notification.remove(), 300);
                    }
                }, 5000);
            }
            
            // Return the data with file_id
            return data;
        } catch (error) {
            console.error('%c ERROR - File upload failed', 'background: #f00; color: white; font-weight: bold;');
            console.error('Error details:', error);
            console.error('Stack trace:', error.stack);
            
            // Show error notification
            showFileNotification(`Error uploading file: ${error.message}`, 'error');
            throw error;
        }
    }
    
    // Helper function to show file notifications
    function showFileNotification(message, type = 'info') {
        // Create notification element
        const notification = document.createElement('div');
        notification.className = `file-notification ${type}`;
        
        // Add icon based on type
        let icon = 'info-circle';
        if (type === 'success') icon = 'check-circle';
        if (type === 'error') icon = 'exclamation-circle';
        if (type === 'uploading') icon = 'sync fa-spin';
        
        notification.innerHTML = `
            <i class="fas fa-${icon}"></i>
            <span>${message}</span>
        `;
        
        // Add to container
        const container = document.querySelector('.chat-messages');
        container.appendChild(notification);
        
        // Show with animation
        setTimeout(() => {
            notification.classList.add('show');
        }, 10);
        
        // Remove after delay unless it's an uploading notification
        if (type !== 'uploading') {
            setTimeout(() => {
                notification.classList.remove('show');
                setTimeout(() => notification.remove(), 300);
            }, 5000);
        }
        
        return notification;
    }

    // Function to add a message to the chat
    // Function to check if a message contains tool-related content
    function checkForToolMention(message) {
        if (!message) return null;
        
        const toolPatterns = [
            /(?:calling|using|executing|running)\s+(?:the\s+)?(\w+)\s+(?:function|tool)/i,
            /I'll\s+(?:now\s+)?(?:use|call|execute)\s+(?:the\s+)?(\w+)/i,
            /Let\s+me\s+(?:use|call|execute)\s+(?:the\s+)?(\w+)/i,
            /(\w+)\s+function\s+(?:to|will)/i
        ];
        
        const knownTools = [
            'extract_features', 'extract_personas', 'get_features', 'get_personas',
            'save_implementation', 'execute_command', 'start_server', 'create_implementation',
            'update_implementation', 'get_implementation', 'save_prd', 'get_prd'
        ];
        
        // Direct tool name check
        for (const tool of knownTools) {
            if (message.toLowerCase().includes(tool)) {
                return tool;
            }
        }
        
        // Pattern matching
        for (const pattern of toolPatterns) {
            const match = message.match(pattern);
            if (match && match[1]) {
                const toolName = match[1].toLowerCase();
                if (knownTools.includes(toolName)) {
                    return toolName;
                }
            }
        }
        
        return null;
    }
    
    function addMessageToChat(role, content, fileData = null, userRole = null, isPartial = false) {
        // Older automatic launch summaries were saved as assistant messages.
        // Hide that exact generated format on replay too, without deleting history.
        if (role === 'assistant' && !fileData && typeof content === 'string'
            && content.startsWith('🚀 **Preview launch summary** — branch: `')
            && content.includes('**Assets**') && content.includes('**Databases**')) return;
        // History messages may close a replayed trail; live text must not close it.
        // Intermediate assistant text is not proof that the turn has ended.
        if (!turnActive && role === 'assistant' && content && content.trim()) finalizeTrail();
        // Skip adding empty messages unless there's an audio indicator
        if (!content || content.trim() === '') {
            if (!fileData || !fileData.audioIndicator) {
                console.log(`Skipping empty ${role} message`);
                return;
            }
        }
        
        // Check for tool mentions in AI messages
        if (role === 'assistant') {
            const detectedTool = checkForToolMention(content);
            if (detectedTool && !document.querySelector('.tool-execution-indicator')) {
                console.log('Tool detected in complete message:', detectedTool);
                window.triggerToolAnimation(detectedTool);
            }
            
            // Check for audio transcription in the response
            const transcription = extractAudioTranscription(content);
            console.log('Checking for transcription. Found:', transcription, 'Last audio element:', window.lastAudioMessageElement);
            
            if (transcription && window.lastAudioMessageElement) {
                // Update the last audio message with transcription
                const transcriptionDiv = window.lastAudioMessageElement.querySelector('.audio-transcription');
                console.log('Found transcription div:', transcriptionDiv);
                if (transcriptionDiv) {
                    transcriptionDiv.textContent = transcription;
                    transcriptionDiv.style.display = 'block';
                    console.log('Updated transcription display');
                }
                // Clear the reference
                window.lastAudioMessageElement = null;
            }
        }
        
        // Detect scheduled / webhook / manual trigger prefix and strip it for display.
        // Format: "[Scheduled run · <trigger> · <ISO timestamp>] <actual prompt>"
        // Set by services/agent-runner.ts so the LLM (and now the UI) can tell
        // a cron/webhook fire apart from a real user message.
        let scheduledMeta = null;
        const scheduledMatch = content.match(/^\[Scheduled run · (\w+) · ([^\]]+)\]\s*([\s\S]*)$/);
        if (scheduledMatch) {
            scheduledMeta = { trigger: scheduledMatch[1], timestamp: scheduledMatch[2] };
            content = scheduledMatch[3];
        }

        // Strip the agent-mode file-context suffix we append in sendMessageToServer.
        // It's wire-only context for the LLM; the user's bubble shouldn't show it
        // on first render OR on history reload. Format:
        //   "...user text...\n\n[Attached file: NAME — available in the sandbox
        //    at /root/data/NAME and downloadable from the Data Room. Read it
        //    directly with pandas / openpyxl / etc.]"
        content = content.replace(/\s*\[Attached file: [^\]]+\]\s*$/s, "").trimEnd();

        // Create message element
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${role}`;

        if (scheduledMeta) {
            messageDiv.classList.add('scheduled-run');
            messageDiv.dataset.trigger = scheduledMeta.trigger;
            messageDiv.dataset.scheduledAt = scheduledMeta.timestamp;
        }

        // If this is a partial message, add a special class
        if (isPartial) {
            messageDiv.classList.add('partial-message');
        }

        // If this is a user message and userRole is provided, add it as a data attribute
        if (role === 'user' && userRole) {
            messageDiv.dataset.userRole = userRole;
        }

        // Create message content
        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';
        contentDiv.id = 'chat-message-content-' + (++messageContentSequence);
        contentDiv.setAttribute('data-raw-content', content);
        
        // Use marked.js to render markdown for assistant messages
        if (role === 'assistant' || role === 'system') {
            contentDiv.innerHTML = marked.parse(content);
        } else {
            // For user messages, escape HTML and preserve line breaks
            const escapedContent = content
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;')
                // .replace(/\n/g, '<br>');
            contentDiv.innerHTML = escapedContent.replace(/\[@([^\]\n]+)\]\(file:([A-Za-z0-9-]+)\)/g, function (_m, name, id) {
                return '<span class="msg-file-chip" role="button" tabindex="0" data-file-id="' + id + '" data-file-name="' + name + '"><i class="fas fa-file-lines" aria-hidden="true"></i>' + name + '</span>';
            });

            
            // Add file attachment indicator(s) if fileData is provided. fileData may be a
            // single object (legacy / audio) OR an array (multi-attach, up to 4).
            const renderOneFile = (fd) => {
                if (!fd) return;
                if (fd.type && fd.type.startsWith('image/') && (fd.previewUrl || fd.url)) {
                    // Image → render an inline thumbnail (like the preview screenshot).
                    const src = fd.previewUrl || fd.url;
                    const link = document.createElement('a');
                    link.href = fd.url || src;
                    link.target = '_blank';
                    link.rel = 'noopener';
                    const img = document.createElement('img');
                    img.src = src;
                    img.alt = fd.name || 'image';
                    link.appendChild(img);
                    contentDiv.appendChild(document.createElement('br'));
                    contentDiv.appendChild(link);
                } else if (fd.name) {
                    const fileAttachment = document.createElement('div');
                    fileAttachment.className = 'file-attachment';
                    const icon = document.createElement('i');
                    icon.className = 'fas fa-paperclip';
                    icon.setAttribute('aria-hidden', 'true');
                    const name = document.createElement('span');
                    name.className = 'file-name';
                    name.textContent = fd.name;
                    const type = document.createElement('span');
                    type.className = 'file-type';
                    const extension = fd.name.includes('.') ? fd.name.split('.').pop() : '';
                    type.textContent = /^[a-z0-9]{1,8}$/i.test(extension) ? extension.toUpperCase() : 'FILE';
                    name.title = fd.name;
                    fileAttachment.append(icon, name, type);
                    contentDiv.appendChild(document.createElement('br'));
                    contentDiv.appendChild(fileAttachment);
                }
            };
            if (fileData) {
                if (Array.isArray(fileData)) {
                    fileData.forEach(renderOneFile);
                } else if (fileData.audioIndicator) {
                    // For audio messages, replace the entire content
                    contentDiv.innerHTML = '';
                    contentDiv.appendChild(fileData.audioIndicator);
                } else {
                    renderOneFile(fileData);
                }
            }
        }
        
        // Prepend a "scheduled trigger" badge if this message came from a non-chat fire
        if (scheduledMeta) {
            const t = new Date(scheduledMeta.timestamp);
            const timeStr = isNaN(t.getTime())
                ? scheduledMeta.timestamp
                : t.toLocaleString(undefined, { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' });
            const label = scheduledMeta.trigger === 'cron' ? 'Scheduled run' :
                          scheduledMeta.trigger === 'webhook' ? 'Webhook trigger' :
                          scheduledMeta.trigger === 'manual' ? 'Manual run' :
                          scheduledMeta.trigger === 'start' ? 'Start trigger' : 'Triggered';
            contentDiv.insertAdjacentHTML('afterbegin',
                '<div class="scheduled-badge"><i class="fas fa-clock"></i> ' + label + ' · ' + timeStr + '</div>'
            );
        }

        // Create copy button
        const copyButton = document.createElement('button');
        copyButton.className = 'message-copy-btn';
        copyButton.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="9" y="9" width="11" height="12" rx="2"/><path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"/></svg>';
        copyButton.title = 'Copy message';
        copyButton.type = 'button';
        copyButton.setAttribute('aria-label', 'Copy full message');
        copyButton.onclick = function() {
            copyMessageToClipboard(contentDiv.getAttribute('data-raw-content') || '', this);
        };
        
        // Create a message actions container
        const messageActions = document.createElement('div');
        messageActions.className = 'message-actions';
        if (role === 'user' || role === 'assistant') messageActions.hidden = true;
        messageActions.appendChild(copyButton);
        
        // Append elements
        if (role === 'user') messageDiv.classList.add('user-external-actions');
        messageDiv.appendChild(contentDiv);
        messageDiv.appendChild(messageActions);
        if (role === 'user' || role === 'assistant') {
            const footer = document.createElement('div');
            footer.className = 'message-footer';
            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'message-expand-btn';
            toggle.hidden = true;
            toggle.setAttribute('aria-controls', contentDiv.id);
            toggle.onclick = () => {
                messageDiv.dataset.expanded = String(messageDiv.dataset.expanded !== 'true');
                updateMessageDisplay(messageDiv);
            };
            const bottomCopy = copyButton.cloneNode(true);
            bottomCopy.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="9" y="9" width="11" height="12" rx="2"/><path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"/></svg>';
            bottomCopy.onclick = function() { copyMessageToClipboard(contentDiv.getAttribute('data-raw-content') || '', this); };
            footer.appendChild(toggle);
            footer.appendChild(bottomCopy);
            messageDiv.appendChild(footer);
            messageDiv.dataset.streaming = String(role === 'assistant' && turnActive);
            contentDiv.addEventListener('load', () => updateMessageDisplay(messageDiv), true);
            requestAnimationFrame(() => updateMessageDisplay(messageDiv));
        }
        
        // Add partial message indicator if needed
        if (isPartial) {
            const partialIndicator = document.createElement('div');
            partialIndicator.className = 'partial-indicator';
            partialIndicator.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> <span>Message in progress...</span>';
            messageDiv.appendChild(partialIndicator);
        }
        
        messageContainer.appendChild(messageDiv);
        
        // Remove typing indicator if it exists
        const typingIndicator = document.querySelector('.typing-indicator');
        if (typingIndicator) {
            typingIndicator.remove();
        }
        
        // Return the message element for reference
        return messageDiv;
    }
    
    // Function to copy message to clipboard
    function updateMessageDisplay(message) {
        if (!message?.isConnected) return;
        const content = message.querySelector('.message-content');
        const toggle = message.querySelector('.message-expand-btn');
        if (!content || !toggle) return;
        const long = content.scrollHeight > 360;
        message.classList.toggle('message-long', long);
        const topActions = message.querySelector('.message-actions');
        if (topActions) topActions.hidden = !long;
        const streaming = message.dataset.streaming === 'true';
        const collapsible = message.classList.contains('user');
        const collapsed = collapsible && long && !streaming && message.dataset.expanded !== 'true';
        message.classList.toggle('message-collapsed', collapsed);
        toggle.hidden = !collapsible || !long || streaming;
        toggle.textContent = collapsed ? 'Show more' : 'Show less';
        toggle.setAttribute('aria-expanded', String(!collapsed));
    }

    function finishMessageDisplay(message) {
        if (!message) return;
        message.dataset.streaming = 'false';
        requestAnimationFrame(() => updateMessageDisplay(message));
    }

    let messageResizeFrame = null;
    window.addEventListener('resize', () => {
        cancelAnimationFrame(messageResizeFrame);
        messageResizeFrame = requestAnimationFrame(() => {
            messageContainer.querySelectorAll('.message').forEach(updateMessageDisplay);
        });
    });

    function copyMessageToClipboard(content, button) {
        // Use the Clipboard API if available
        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(content).then(() => {
                // Show success feedback
                showMessageCopied(button);
            }).catch(err => {
                console.error('Failed to copy text: ', err);
                // Fallback to older method
                fallbackCopyToClipboard(content, button);
            });
        } else {
            // Fallback for older browsers or non-secure contexts
            fallbackCopyToClipboard(content, button);
        }
    }
    
    // Fallback copy method for older browsers
    function fallbackCopyToClipboard(content, button) {
        const textArea = document.createElement("textarea");
        textArea.value = content;
        textArea.style.position = "fixed";
        textArea.style.left = "-999999px";
        textArea.style.top = "-999999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        
        try {
            if (!document.execCommand('copy')) throw new Error('Clipboard unavailable');
            // Show success feedback
            showMessageCopied(button);
        } catch (err) {
            console.error('Failed to copy text: ', err);
            alert('Failed to copy message');
        }
        
        document.body.removeChild(textArea);
    }

    function showMessageCopied(button) {
        if (!button._copyOriginal) button._copyOriginal = button.innerHTML;
        clearTimeout(button._copyTimer);
        button.textContent = 'Copied';
        button.setAttribute('aria-label', 'Message copied');
        button.classList.add('copied');
        button._copyTimer = setTimeout(() => {
            button.innerHTML = button._copyOriginal;
            button.setAttribute('aria-label', 'Copy full message');
            button.classList.remove('copied');
        }, 2000);
    }
    
    // Function to show a function call indicator
    // Read/inspect tools are grouped under a steady "Gathering information…" header so the
    // indicator stays PUT (no flicker) while the agent investigates; the specific action
    // (which file / preview command / branch) shows on a second line via tool_detail.
    const INVESTIGATION_TOOLS = new Set([
        'queryCodebase', 'inspectPreview', 'getFileContent', 'getFileList',
        'getRecentActivities', 'getTicketDetails', 'getPendingTickets', 'getProjectContext',
    ]);

    // Persistent status indicator. If one already exists we UPDATE it in place instead of
    // remove+re-add — that flicker (pill popping on/off between tool calls) is exactly what
    // made it unreadable. It only clears when the final answer starts streaming.
    function showFunctionCallIndicator(functionName, opts) {
        opts = opts || {};
        const investigation = !!opts.investigation || INVESTIGATION_TOOLS.has(functionName);
        const details = getFunctionDetails(functionName);
        // ONE stable header for the whole turn — "Working…" — with the specific
        // action on the detail line. Swapping the header per tool made the pill
        // churn through half a dozen labels while nothing visibly progressed.
        const label = 'Working';
        const icon = investigation ? 'fa-magnifying-glass' : (details.icon || 'fa-cog');
        const color = investigation ? '#a78bfa' : (details.color || '#94a3b8');
        const detailText = opts.detail || details.label || (investigation ? 'Gathering information' : '');

        return trailStep({ icon, color, detail: detailText, label, key: opts.key, tool: functionName });
    }

    // ── The working trail ────────────────────────────────────────────────────
    //
    // One pill that rewrote itself told you the agent was busy and nothing else — on a
    // large codebase it sat on "Reading the codebase" for minutes while a dozen distinct
    // things happened underneath. The trail ACCUMULATES those steps on a connected line,
    // so you can see what it's actually doing, and it stays in the transcript afterwards
    // (collapsed) so you can go back and read what happened.
    let activeTrail = null;
    let trailTimer = null;

    function finishWorkPhase() {
        finalizeTrail(activeTrail?.dataset.warning === 'true' ? 'Worked · last step failed' : 'Worked');
    }

    function beginResponseBlock() {
        finishWorkPhase();
        finishMessageDisplay(currentStreamingEl);
        currentStreamingEl = null;
    }

    function touchTrail() {
        if (!activeTrail) return;
        activeTrail.dataset.lastActivity = String(Date.now());
        updateTrailMeta(activeTrail);
    }

    // One glyph per KIND of work — every row carrying the same magnifying glass made
    // the column unreadable at a glance.
    const TRAIL_ICONS = {
        getFileContent: 'fa-file-lines', getFileList: 'fa-folder-open',
        queryCodebase: 'fa-code', inspectPreview: 'fa-desktop',
        getTicketDetails: 'fa-ticket', getPendingTickets: 'fa-ticket',
        getRecentActivities: 'fa-clock-rotate-left', getProjectContext: 'fa-table-columns',
        createTickets: 'fa-plus', updateFileContent: 'fa-pen', patchFileContent: 'fa-pen',
    };

    function trailStep(step) {
        if (step.tool && TRAIL_ICONS[step.tool]) step.icon = TRAIL_ICONS[step.tool];
        if (!activeTrail || !activeTrail.isConnected) {
            activeTrail = document.createElement('div');
            activeTrail.className = 'agent-trail is-running is-collapsed';
            activeTrail.dataset.started = String(Date.now());
            activeTrail.dataset.lastActivity = String(Date.now());
            clearInterval(trailTimer);
            trailTimer = setInterval(() => {
                if (!activeTrail || !activeTrail.isConnected) {
                    clearInterval(trailTimer);
                    trailTimer = null;
                    return;
                }
                updateTrailMeta(activeTrail);
            }, 1000);
            activeTrail.innerHTML = `
                <button type="button" class="agent-trail-head" aria-expanded="false">
                    <span class="agent-trail-spinner"></span>
                    <span class="agent-trail-title">Working</span>
                    <span class="agent-trail-meta"></span>
                    <i class="fas fa-chevron-down agent-trail-caret"></i>
                </button>
                <div class="agent-trail-steps"></div>`;
            activeTrail.querySelector('.agent-trail-head').addEventListener('click', function () {
                const collapsed = activeTrail_toggle(this.closest('.agent-trail'));
                this.setAttribute('aria-expanded', String(!collapsed));
            });
            messageContainer.appendChild(activeTrail);
        }

        touchTrail();
        if (step.warning) {
            activeTrail.dataset.warning = 'true';
            // A subsequent retry must not overwrite the failure in the trail.
            if (!step.key) step.key = 'warning-' + Date.now();
        } else if (activeTrail.dataset.warning === 'true') {
            // The agent carried on after the failed step (usually a retry that worked):
            // the row stays in the trail, but the turn did not end on a problem.
            activeTrail.dataset.warning = 'recovered';
        }
        const steps = activeTrail.querySelector('.agent-trail-steps');
        const text = step.detail || step.label || 'Thinking…';
        activeTrail.dataset.action = text;
        updateTrailMeta(activeTrail);

        // The same tool CALL reporting again refines its own row instead of adding
        // another: a file is requested by id, so the first line can only say "Reading a
        // file" — the result names it, and that name belongs on the same line.
        if (step.key) {
            const existing = steps.querySelector('[data-key="' + step.key + '"]');
            if (existing) {
                existing.dataset.text = text;
                var t = existing.querySelector('.agent-trail-text');
                if (t) t.textContent = text;
                return activeTrail;
            }
        }

        const last = steps.lastElementChild;
        // Don't stack the same line twice — a tool that reports progress repeatedly
        // should update its row, not add another identical one.
        if (last && last.dataset.text === text) {
            last.classList.add('is-current');
            return activeTrail;
        }
        // The generic label lands first ("Inspect preview"), the specific detail a beat
        // later ("Inspecting the live preview — …"). Same call, one row.
        if (last && step.tool && last.dataset.tool === step.tool && !last.dataset.key && step.detail) {
            last.dataset.text = text;
            if (step.key) last.dataset.key = step.key;
            const t0 = last.querySelector('.agent-trail-text');
            if (t0) t0.textContent = text;
            last.classList.add('is-current');
            return activeTrail;
        }
        if (last) last.classList.remove('is-current');

        const row = document.createElement('div');
        row.className = 'agent-trail-step is-current';
        row.dataset.text = text;
        if (step.tool) row.dataset.tool = step.tool;
        if (step.key) row.dataset.key = step.key;
        row.innerHTML = `
            <span class="agent-trail-dot" style="--tool-color:${step.color || '#94a3b8'}">
                <i class="fas ${step.icon || 'fa-cog'}"></i>
            </span>
            <span class="agent-trail-text"></span>`;
        row.querySelector('.agent-trail-text').textContent = text;
        steps.appendChild(row);
        updateTrailMeta(activeTrail);
        scrollToBottom();
        return activeTrail;
    }

    function activeTrail_toggle(trail) {
        if (!trail) return false;
        const collapsed = trail.classList.toggle('is-collapsed');
        return collapsed;
    }

    // A banner in the transcript while the agent summarizes older turns, then a quiet
    // marker of where it happened. The trail keeps its own "Condensing" step too.
    function contextCondenseBanner(state, progress) {
        const banner = document.createElement('div');
        banner.className = 'context-condense';
        banner.setAttribute('role', 'status');
        banner.dataset.state = state;
        const icon = document.createElement('i');
        icon.className = state === 'working' ? 'fas fa-spinner fa-spin' : 'fas fa-compress-alt';
        icon.setAttribute('aria-hidden', 'true');
        const text = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = state === 'working'
            ? 'Condensing earlier conversation…' + (progress && progress.total ? ' ' + progress.done + ' of ' + progress.total : '')
            : 'Earlier conversation condensed';
        const note = document.createElement('span');
        note.textContent = state === 'working'
            ? 'This chat is long, so the agent is summarizing older turns to keep working. Nothing is deleted.'
            : 'The agent now works from a summary of older turns. The full history stays in this chat.';
        text.append(title, note);
        banner.append(icon, text);
        return banner;
    }
    function showContextCondense(state, progress) {
        const trail = activeTrail && activeTrail.isConnected ? activeTrail : null;
        let banner = messageContainer.querySelector('.context-condense[data-state="working"]');
        const next = contextCondenseBanner(state, progress);
        if (banner) banner.replaceWith(next);
        else if (trail) trail.after(next);
        else messageContainer.appendChild(next);
        if (trail) {
            if (state === 'working') trail.dataset.condensing = '1'; else delete trail.dataset.condensing;
            trail.dataset.lastActivity = String(Date.now());
            updateTrailMeta(trail);
        }
        scrollToBottom();
    }

    function updateTrailMeta(trail) {
        if (!trail) return;
        const count = trail.querySelectorAll('.agent-trail-step').length;
        const secs = Math.max(1, Math.round((Date.now() - Number(trail.dataset.started || Date.now())) / 1000));
        const meta = trail.querySelector('.agent-trail-meta');
        if (meta) meta.textContent = count + (count === 1 ? ' step' : ' steps') + ' · ' + secs + 's';
        if (trail.classList.contains('is-running')) {
            const silent = Math.floor((Date.now() - Number(trail.dataset.lastActivity || trail.dataset.started)) / 1000);
            const title = trail.querySelector('.agent-trail-title');
            if (title && trail.dataset.condensing) title.textContent = 'Condensing earlier context…';
            else if (title) title.textContent = silent >= 30
                ? 'Waiting for a response — no update for ' + silent + 's'
                : (trail.dataset.action || 'Thinking…');
        }
    }

    /** Replay a SAVED trail from history: same component, already finished. */
    function renderSavedTrail(steps, endReason, phase = false) {
        activeTrail = null;                       // never continue a historical trail
        steps.forEach((st) => trailStep({ detail: st.text, tool: st.tool, warning: st.warning }));
        // History keeps the marker of where the conversation was condensed.
        const condensedTrail = steps.some((st) => st.tool === 'compactContext') ? activeTrail : null;
        if (phase) finishWorkPhase();
        else finalizeTrail(endReason === 'error' ? 'Failed' : endReason === 'stopped' ? 'Stopped'
            : endReason && endReason !== 'complete' ? 'Interrupted — ' + endReason : undefined);
        if (condensedTrail && condensedTrail.isConnected) condensedTrail.after(contextCondenseBanner('done'));
    }

    // Offsets refer to the persisted, citation-cleaned content. Old records have no
    // offsets and retain their legacy rendering; never guess boundaries in prose.
    function assistantTimelineParts(message) {
        const content = message.content || '';
        const steps = message.activity_trail;
        if (!Array.isArray(steps) || !steps.length) return null;
        let previous = 0;
        for (const step of steps) {
            if (!Number.isInteger(step.afterText) || step.afterText < previous || step.afterText > content.length) return null;
            previous = step.afterText;
        }
        const parts = [];
        let cursor = 0;
        for (const step of steps) {
            if (step.afterText > cursor) {
                const text = content.slice(cursor, step.afterText);
                if (text.trim()) parts.push({ kind: 'message', text });
                cursor = step.afterText;
            }
            const last = parts[parts.length - 1];
            if (last?.kind === 'actions' && last.offset === cursor) last.steps.push(step);
            else parts.push({ kind: 'actions', offset: cursor, steps: [step] });
        }
        const tail = content.slice(cursor);
        if (tail.trim()) parts.push({ kind: 'message', text: tail });
        return parts;
    }

    // Build cards follow the reply that started the build; other cards precede it.
    function renderSavedInlineArtifacts(message, trailing = false) {
        (message.page_previews || message.pagePreviews || []).forEach(artifact => {
            if (artifact?.id && artifact.kind && (artifact.kind === 'build_run') === trailing) renderChatArtifact(artifact, {replay:true});
        });
    }

    function renderAssistantTimeline(message) {
        const parts = assistantTimelineParts(message);
        if (!parts) return false;
        let lastMessage = null;
        const finalTextIndex = parts.findLastIndex(part => part.kind === 'message');
        parts.forEach((part, index) => {
            if (index === finalTextIndex) renderSavedInlineArtifacts(message);
            if (part.kind === 'message') lastMessage = addMessageToChat('assistant', part.text);
            else renderSavedTrail(part.steps, message.end_reason, index < parts.length - 1);
        });
        renderSavedInlineArtifacts(message, true);
        if (finalTextIndex < 0) renderSavedInlineArtifacts(message);
        if (lastMessage && message.end_reason) markMessageEndReason(lastMessage, message.end_reason);
        return true;
    }

    /** The turn is over: stamp the trail, collapse it, and leave it in the transcript. */
    function finalizeTrail(outcome) {
        // A turn that ended mid-condense leaves no spinner behind.
        messageContainer.querySelectorAll('.context-condense[data-state="working"]').forEach((el) => el.remove());
        clearInterval(trailTimer);
        trailTimer = null;
        if (!activeTrail || !activeTrail.isConnected) { activeTrail = null; return; }
        const trail = activeTrail;
        activeTrail = null;
        updateTrailMeta(trail);
        trail.classList.remove('is-running');
        trail.classList.add('is-done', 'is-collapsed');
        const terminal = outcome || (trail.dataset.warning === 'true' ? 'Completed · last step failed' : 'Completed');
        trail.dataset.outcome = terminal === 'Completed' || terminal === 'Worked' ? 'success'
            : terminal === 'Failed' ? 'failed'
            : terminal === 'Stopped' ? 'stopped' : 'warning';
        const title = trail.querySelector('.agent-trail-title');
        if (title) title.textContent = terminal;
        const head = trail.querySelector('.agent-trail-head');
        if (head) head.setAttribute('aria-expanded', 'false');
        const current = trail.querySelector('.agent-trail-step.is-current');
        if (current) current.classList.remove('is-current');
    }

    // Update just the second line of the live indicator (the specific action).
    function setToolDetail(indicator, text) {
        // The detail line WAS the pill's second row; it's a step on the trail now, so a
        // stream of details reads as a sequence instead of overwriting itself.
        if (!text) return;
        trailStep({ detail: text, icon: 'fa-magnifying-glass', color: '#a78bfa' });
    }
    
    // Function to show a function call success message
    function showFunctionCallSuccess(functionName, type) {
        // Remove any existing function call indicators
        removeFunctionCallIndicator();
        
        // Get function details
        const functionDetails = getFunctionDetails(functionName);
        
        // Create the success element
        const successElement = document.createElement('div');
        successElement.className = 'function-call-success';
        
        // Add function-specific class for styling
        const functionType = functionName.includes('features') ? 'features' :
                           functionName.includes('personas') ? 'personas' :
                           functionName.includes('implementation') ? 'implementation' :
                           functionName === 'execute_command' ? 'execute_command' :
                           functionName === 'start_server' ? 'start_server' :
                           type || 'generic';
        successElement.classList.add(`function-${functionType}`);
        
        let message = '';
        if (type === 'features') {
            message = 'Features extracted and saved successfully!';
        } else if (type === 'personas') {
            message = 'Personas extracted and saved successfully!';
        } else if (type === 'prd') {
            message = 'PRD generated and saved successfully!';
        } else if (type === 'command_output' || functionName === 'execute_command') {
            message = 'Command executed successfully!';
        } else if (type === 'implementation') {
            message = 'Implementation saved successfully!';
        } else if (type === 'design') {
            message = 'Design schema created successfully!';
        } else if (type === 'tickets') {
            message = 'Tickets generated successfully!';
        } else if (type === 'checklist') {
            message = 'Checklist updated successfully!';
        } else {
            message = 'Function call completed successfully!';
        }
        
        successElement.innerHTML = `
            <div class="function-call-icon">✓</div>
            <div class="function-call-text">
                <div class="function-name">${functionName}()</div>
                <div class="function-result">
                    ${message}<br>
                    <small>${functionDetails.successMessage || 'Results have been processed and saved.'}</small>
                </div>
            </div>
        `;
        
        // Add to message container
        messageContainer.appendChild(successElement);
        scrollToBottom();
        
        // Remove after a delay
        setTimeout(() => {
            if (successElement.parentNode) {
                successElement.classList.add('fade-out');
                setTimeout(() => {
                    if (successElement.parentNode) {
                        successElement.remove();
                    }
                }, 500); // fade out time
            }
        }, 4000); // show for 4 seconds
    }

    // Function to add a permanent mini indicator of function call success
    function addFunctionCallMiniIndicator(functionName, type) {
        // Create mini indicator
        const miniIndicator = document.createElement('div');
        miniIndicator.className = 'function-mini-indicator';
        
        let icon = '';
        if (type === 'features') icon = '📋';
        else if (type === 'personas') icon = '👥';
        else if (type === 'prd') icon = '📄';
        else icon = '✓';
        
        miniIndicator.innerHTML = `
            <span class="mini-icon">${icon}</span>
            <span class="mini-name">${functionName}</span>
        `;
        
        // Add it to the message container
        messageContainer.appendChild(miniIndicator);
        
        // Add fade-in animation
        setTimeout(() => {
            miniIndicator.classList.add('show');
        }, 100);
    }
    
    // Helper function to get function details for UI display
    function getFunctionDetails(functionName) {
        const functionDetails = {
            'extract_features': {
                label: 'Extracting features',
                icon: 'fa-layer-group',
                color: '#a78bfa',
            },
            'extract_personas': {
                label: 'Extracting personas',
                icon: 'fa-users',
                color: '#f472b6',
            },
            'get_features': {
                label: 'Loading features',
                icon: 'fa-layer-group',
                color: '#a78bfa',
            },
            'get_personas': {
                label: 'Loading personas',
                icon: 'fa-users',
                color: '#f472b6',
            },
            'extract_prd': {
                label: 'Generating PRD',
                icon: 'fa-file-alt',
                color: '#60a5fa',
            },
            'get_prd': {
                label: 'Loading PRD',
                icon: 'fa-file-alt',
                color: '#60a5fa',
            },
            'execute_command': {
                label: 'Running command',
                icon: 'fa-terminal',
                color: '#fbbf24',
            },
            'start_server': {
                label: 'Starting server',
                icon: 'fa-server',
                color: '#34d399',
            },
            'save_implementation': {
                label: 'Saving implementation',
                icon: 'fa-code',
                color: '#34d399',
            },
            'create_prd': {
                label: 'Creating PRD',
                icon: 'fa-file-alt',
                color: '#60a5fa',
            },
            'create_implementation': {
                label: 'Creating implementation plan',
                icon: 'fa-code',
                color: '#34d399',
            },
            'update_implementation': {
                label: 'Updating implementation',
                icon: 'fa-code',
                color: '#34d399',
            },
            'get_implementation': {
                label: 'Loading implementation',
                icon: 'fa-code',
                color: '#34d399',
            },
            'save_features': {
                label: 'Saving features',
                icon: 'fa-layer-group',
                color: '#a78bfa',
            },
            'save_personas': {
                label: 'Saving personas',
                icon: 'fa-users',
                color: '#f472b6',
            },
            'design_schema': {
                label: 'Designing database schema',
                icon: 'fa-database',
                color: '#fb923c',
            },
            'generate_tickets': {
                label: 'Generating tickets',
                icon: 'fa-ticket-alt',
                color: '#fb923c',
            },
            'checklist_tickets': {
                label: 'Creating ticket checklist',
                icon: 'fa-tasks',
                color: '#fb923c',
            },
            'update_checklist_ticket': {
                label: 'Updating checklist',
                icon: 'fa-tasks',
                color: '#fb923c',
            },
            'get_next_ticket': {
                label: 'Getting next ticket',
                icon: 'fa-ticket-alt',
                color: '#fb923c',
            },
            'implement_ticket': {
                label: 'Implementing ticket',
                icon: 'fa-hammer',
                color: '#fb923c',
            },
            'web_search': {
                label: 'Searching the web',
                icon: 'fa-globe',
                color: '#38bdf8',
            },
            'web_search_20250305': {
                label: 'Searching the web',
                icon: 'fa-globe',
                color: '#38bdf8',
            },
            'google_search': {
                label: 'Searching the web',
                icon: 'fa-globe',
                color: '#38bdf8',
            },
            'previewPage': {
                label: 'Generating preview page',
                icon: 'fa-window-maximize',
                color: '#a78bfa',
            },
            'getProjectDashboard': {
                label: 'Loading project dashboard',
                icon: 'fa-th-large',
                color: '#94a3b8',
            },
            'lookupTechnologySpecs': {
                label: 'Researching technology',
                icon: 'fa-microscope',
                color: '#38bdf8',
            },
            'streamDocumentContent': {
                label: 'Writing document',
                icon: 'fa-pen-fancy',
                color: '#60a5fa',
            },
            'patchFileContent': {
                label: 'Editing document',
                icon: 'fa-edit',
                color: '#60a5fa',
            },
            'updateFileContent': {
                label: 'Updating document',
                icon: 'fa-file-alt',
                color: '#60a5fa',
            },
            'createTickets': {
                label: 'Creating tickets',
                icon: 'fa-ticket-alt',
                color: '#fb923c',
            },
            'scheduleTickets': {
                label: 'Scheduling tickets',
                icon: 'fa-calendar-alt',
                color: '#fb923c',
            },
            'savePRD': {
                label: 'Saving PRD',
                icon: 'fa-file-alt',
                color: '#60a5fa',
            },
            'getFileList': {
                label: 'Checking project files',
                icon: 'fa-folder-open',
                color: '#94a3b8',
            },
            'getFileContent': {
                label: 'Reading file',
                icon: 'fa-file-code',
                color: '#94a3b8',
            },
            'setProjectStack': {
                label: 'Setting tech stack',
                icon: 'fa-layer-group',
                color: '#a78bfa',
            },
            'getRecentActivities': {
                label: 'Checking recent activity',
                icon: 'fa-history',
                color: '#94a3b8',
            },
            'getTicketDetails': {
                label: 'Loading ticket details',
                icon: 'fa-ticket-alt',
                color: '#fb923c',
            },
            'retryTicket': {
                label: 'Retrying ticket',
                icon: 'fa-redo',
                color: '#fb923c',
            },
            'sendTicketMessage': {
                label: 'Sending instructions to the ticket agent',
                icon: 'fa-comment-dots',
                color: '#fb923c',
            },
        };

        // Fallback: auto-generate a label from the function name.
        const details = functionDetails[functionName];
        if (details) return details;

        // Composio tools are UPPER_SNAKE (e.g. COMPOSIO_MULTI_EXECUTE_TOOL,
        // GMAIL_SEND_EMAIL, SLACK_SEND_MESSAGE). The camelCase splitter below would
        // put a space before EVERY letter ("C o m p o s i o…"), so handle these
        // explicitly: strip a COMPOSIO_ prefix, words come from the underscores.
        if (/^[A-Z0-9]+(_[A-Z0-9]+)+$/.test(functionName)) {
            if (functionName === 'COMPOSIO_MULTI_EXECUTE_TOOL' || functionName === 'COMPOSIO_EXECUTE_TOOL') {
                return { label: 'Using connected tools', icon: 'fa-plug', color: '#38bdf8' };
            }
            const words = functionName.replace(/^COMPOSIO_/, '').split('_');
            const cLabel = words.join(' ').toLowerCase().replace(/^./, c => c.toUpperCase());
            return { label: cLabel, icon: 'fa-plug', color: '#38bdf8' };
        }

        const label = functionName
            .replace(/([A-Z])/g, ' $1')
            .replace(/_/g, ' ')
            .replace(/^\s+/, '')
            .replace(/\s+/g, ' ')
            .toLowerCase()
            .replace(/^./, c => c.toUpperCase());
        return { label, icon: 'fa-cog', color: '#94a3b8' };
    }
    
    // Function to remove any function call indicators
    // instant=true skips animation (used when replacing with a new pill)
    // force=true removes even mid-turn — for the events that genuinely END the
    // work: turn complete, stop, error, or a blocking question to the user.
    // Without force, a call while the assistant is still working is IGNORED:
    // tool-completion notifications used to tear the pill down and the next tool
    // rebuilt it, which is what made it flash on and off all turn.
    function removeFunctionCallIndicator(instant = false, force = false) {
        if (turnActive && !force) return;
        // The trail is KEPT — collapsed, with its steps intact — because the whole point
        // is being able to go back and see what the agent did. Only the legacy pills go.
        finalizeTrail();
        const existingIndicators = document.querySelectorAll('.function-call-indicator, .function-call-success');
        existingIndicators.forEach(indicator => {
            if (instant) {
                indicator.remove();
                return;
            }
            // Fade out, then remove
            indicator.classList.add('tool-pill-exit');
            indicator.addEventListener('animationend', () => indicator.remove(), { once: true });
            // Safety fallback in case animationend doesn't fire
            setTimeout(() => { if (indicator.parentNode) indicator.remove(); }, 350);
        });
    }
    
    // Add new function to detect function calls in text and show indicators
    function checkForFunctionCall(text) {
        // More comprehensive patterns to detect function calls in the AI's text
        const patterns = [
            // Standard function call patterns
            /(?:I'll|I will|Let me|I'm going to|I am going to)\s+(?:call|use|execute|run)\s+(?:the\s+)?`?(\w+)`?\s+function/i,
            
            // Direct function mentions
            /(?:calling|executing|running|using)\s+(?:the\s+)?`?(\w+)`?\s+function/i,
            
            // Code block style mentions
            /```(?:python|js|javascript)?\s*(?:function\s+)?(\w+)\s*\(/i,
            
            // Now let's/I'm extracting patterns
            /(?:Now|I'm|I am)\s+(?:extracting|getting)\s+(?:the\s+)?(\w+)/i,
            
            // Calling with specific syntax
            /(?:extract_(\w+)|get_(\w+))\(/i
        ];
        
        // Check each pattern
        for (const pattern of patterns) {
            const match = text.match(pattern);
            if (match) {
                let functionName = '';
                
                // Special case for the last pattern with capturing groups
                if (pattern.toString().includes('extract_') && (match[1] || match[2])) {
                    functionName = match[1] ? `extract_${match[1]}` : `get_${match[2]}`;
                } else if (match[1]) {
                    functionName = match[1].toLowerCase();
                    
                    // Handle some common variations
                    if (functionName === 'extract' || functionName === 'extracting') functionName = 'extract_features';
                    if (functionName === 'features') functionName = 'extract_features';
                    if (functionName === 'personas') functionName = 'extract_personas';
                    if (functionName === 'prd') functionName = 'extract_prd';
                }
                
                // Only show for known functions to avoid false positives
                const knownFunctions = ['extract_features', 'extract_personas', 'get_features', 'get_personas', 'extract_prd', 'get_prd', 'execute_command', 'start_server', 'save_implementation'];
                
                if (knownFunctions.includes(functionName)) {
                    showFunctionCallIndicator(functionName);
                    return; // Exit after finding the first match
                }
            }
        }
    }
    
    // Function to clear all messages from the chat
    function clearChatMessages() {
        messageContainer.innerHTML = '';
    }
    
    // Smart scroll management - tracks user intent
    let userScrolledUp = false;
    let lastScrollTop = 0;
    let scrollPending = false;
    // Pause before the next streaming frame, including small wheel/trackpad steps.
    let upwardIntent = false;
    function pauseFollowing() { upwardIntent = true; userScrolledUp = true; }
    chatMessages.addEventListener('wheel', event => {
        if (event.deltaY < 0) pauseFollowing();
        else if (event.deltaY > 0) upwardIntent = false;
    }, { passive: true });
    chatMessages.addEventListener('pointerdown', () => { upwardIntent = false; }, { passive: true });
    let touchY = null;
    chatMessages.addEventListener('touchstart', event => { touchY = event.touches[0]?.clientY ?? null; }, { passive: true });
    chatMessages.addEventListener('touchmove', event => {
        const y = event.touches[0]?.clientY;
        if (touchY !== null && y !== undefined) {
            if (y > touchY) pauseFollowing();
            else if (y < touchY) upwardIntent = false;
        }
        touchY = y ?? null;
    }, { passive: true });
    chatMessages.addEventListener('keydown', event => {
        if (event.target.closest('input, textarea, [contenteditable="true"]')) return;
        if (['ArrowUp', 'PageUp', 'Home'].includes(event.key) || (event.key === ' ' && event.shiftKey)) pauseFollowing();
        else if (['ArrowDown', 'PageDown', 'End', ' '].includes(event.key)) upwardIntent = false;
    });
    chatMessages.addEventListener('scroll', function() {
        const top = chatMessages.scrollTop;
        const distance = chatMessages.scrollHeight - top - chatMessages.clientHeight;
        if (top < lastScrollTop) userScrolledUp = true;
        // Resume only when the reader actually returns to the bottom.
        else if (!upwardIntent && distance <= 2) userScrolledUp = false;
        lastScrollTop = top;
    });

    // Function to scroll to the bottom of the chat
    // Find the last .message.assistant in the container, regardless of other
    // elements (indicators, typing dots) appended after it.
    function getLastAssistantMessage() {
        const all = messageContainer.querySelectorAll('.message.assistant');
        return all.length ? all[all.length - 1] : null;
    }

    // Cards, diagrams and images in the history finish rendering after the first jump and
    // push the latest message down. Stay at the bottom while they settle (up to 5s; diagrams load a large library),
    // unless the user scrolls up or opens another chat.
    function holdAtBottomWhileSettling(loadVersion) {
        const until = performance.now() + 5000;
        let lastHeight = chatMessages.scrollHeight;
        const tick = () => {
            if (loadVersion !== conversationLoadVersion || userScrolledUp || performance.now() > until) return;
            if (chatMessages.scrollHeight !== lastHeight) {
                lastHeight = chatMessages.scrollHeight;
                chatMessages.scrollTop = chatMessages.scrollHeight;
                lastScrollTop = chatMessages.scrollTop;
            }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    }

    function scrollToBottom(force = false) {
        if (force) {
            upwardIntent = false;
            userScrolledUp = false;
            chatMessages.scrollTop = chatMessages.scrollHeight;
            lastScrollTop = chatMessages.scrollTop;
            return;
        }

        if (userScrolledUp || scrollPending) {
            return;
        }

        // Batch scroll updates to once per frame for smoothness
        scrollPending = true;
        requestAnimationFrame(() => {
            if (!userScrolledUp) {
                chatMessages.scrollTop = chatMessages.scrollHeight;
                lastScrollTop = chatMessages.scrollTop;
            }
            scrollPending = false;
        });
    }
    
    // Function to handle tool progress updates
    function handleToolProgress(data) {
        const { tool_name, message, progress_percentage } = data;
        
        // Find or create progress indicator
        let progressIndicator = document.querySelector('.tool-progress-indicator');
        if (!progressIndicator) {
            progressIndicator = document.createElement('div');
            progressIndicator.className = 'tool-progress-indicator';
            messageContainer.appendChild(progressIndicator);
        }
        
        // Update progress UI
        let progressBar = '';
        if (progress_percentage !== null && progress_percentage >= 0) {
            progressBar = `
                <div class="progress-bar-container">
                    <div class="progress-bar" style="width: ${progress_percentage}%"></div>
                </div>
            `;
        }
        
        // Error state
        const isError = progress_percentage < 0;
        const statusClass = isError ? 'error' : (progress_percentage === 100 ? 'success' : 'active');
        
        progressIndicator.className = `tool-progress-indicator ${statusClass}`;
        progressIndicator.innerHTML = `
            <div class="tool-progress-content">
                <div class="tool-progress-header">
                    <i class="fas ${isError ? 'fa-exclamation-circle' : (progress_percentage === 100 ? 'fa-check-circle' : 'fa-cog fa-spin')}"></i>
                    <span class="tool-name">${tool_name}</span>
                </div>
                <div class="tool-progress-message">${message}</div>
                ${progressBar}
            </div>
        `;
        
        // Remove on completion or error
        if (progress_percentage === 100 || progress_percentage < 0) {
            setTimeout(() => {
                progressIndicator.classList.add('fade-out');
                setTimeout(() => progressIndicator.remove(), 500);
            }, 2000);
        }
        
        scrollToBottom();
    }
    
    // Heartbeat and connection monitoring functions
    function startHeartbeat() {
        // Clear any existing interval
        if (heartbeatInterval) {
            clearInterval(heartbeatInterval);
        }
        
        lastHeartbeatResponse = Date.now();
    }
    
    function stopHeartbeat() {
        if (heartbeatInterval) {
            clearInterval(heartbeatInterval);
            heartbeatInterval = null;
        }
    }
    
    function startConnectionMonitor() {
        connectionMonitorInterval = setInterval(() => {
            const timeSinceLastHeartbeat = Date.now() - lastHeartbeatResponse;
            
            // Be more lenient during streaming operations
            const heartbeatTimeout = isStreaming ? 120000 : 60000;  // 2 minutes during streaming, 1 minute otherwise
            
            if (timeSinceLastHeartbeat > heartbeatTimeout) {
                // Closing the socket aborts any in-flight turn server-side, so say
                // plainly why — this used to look like the agent stopping for no reason.
                console.warn(`No message from the server for ${heartbeatTimeout/1000}s — closing the socket` +
                    (isStreaming ? ' (this will interrupt the reply in progress)' : ''));
                showConnectionStatus('unstable');
                
                // Force reconnect
                if (socket && socket.readyState === WebSocket.OPEN) {
                    socket.close();
                }
            }
        }, 5000);  // Check every 5 seconds
    }
    
    function stopConnectionMonitor() {
        if (connectionMonitorInterval) {
            clearInterval(connectionMonitorInterval);
            connectionMonitorInterval = null;
        }
    }
    
    function showConnectionStatus(status, current = 0, max = 0) {
        return;
        let statusElement = document.querySelector('.connection-status');
        if (!statusElement) {
            statusElement = document.createElement('div');
            statusElement.className = 'connection-status';
            document.body.appendChild(statusElement);
        }
        
        switch (status) {
            case 'disconnected':
                statusElement.innerHTML = `
                    <i class="fas fa-exclamation-triangle"></i>
                    <span>Connection lost. Attempting to reconnect...</span>
                `;
                statusElement.className = 'connection-status warning';
                break;
                
            case 'reconnecting':
                statusElement.innerHTML = `
                    <i class="fas fa-sync fa-spin"></i>
                    <span>Reconnecting... (${current}/${max})</span>
                `;
                statusElement.className = 'connection-status warning';
                break;
                
            case 'failed':
                statusElement.innerHTML = `
                    <i class="fas fa-times-circle"></i>
                    <span>Connection failed. Please refresh the page.</span>
                    <button onclick="location.reload()" class="refresh-btn">Refresh</button>
                `;
                statusElement.className = 'connection-status error';
                break;
                
            case 'unstable':
                statusElement.innerHTML = `
                    <i class="fas fa-wifi"></i>
                    <span>Connection unstable...</span>
                `;
                statusElement.className = 'connection-status warning';
                break;
                
            // case 'connected':
            //     statusElement.innerHTML = `
            //         <i class="fas fa-check-circle"></i>
            //         <span>Connected</span>
            //     `;
            //     statusElement.className = 'connection-status success';
            //     setTimeout(() => {
            //         statusElement.classList.add('fade-out');
            //         setTimeout(() => statusElement.remove(), 500);
            //     }, 3000);
            //     break;
        }
    }
    
    // Draft message management
    function saveDraftMessage(message) {
        if (message && message.trim()) {
            const draftData = {
                message: message,
                conversationId: currentConversationId || '',
                timestamp: Date.now()
            };
            localStorage.setItem('chat_draft', JSON.stringify(draftData));
        }
    }
    
    // Files attached on the project Home composer arrive through IndexedDB. Take them
    // once (read and delete in one transaction) and attach them like a normal pick.
    function takeHomeFiles() {
        if (!currentProjectId || !window.indexedDB) return;
        let open;
        try { open = indexedDB.open('lfg-home-handoff', 1); } catch (_) { return; }
        open.onupgradeneeded = () => open.result.createObjectStore('files');
        open.onsuccess = () => {
            const tx = open.result.transaction('files', 'readwrite'), store = tx.objectStore('files');
            const get = store.get(currentProjectId);
            get.onsuccess = () => { if (get.result) store.delete(currentProjectId); };
            tx.oncomplete = () => {
                open.result.close();
                (Array.isArray(get.result) ? get.result : []).forEach((file) => { if (window.attachFileToComposer) window.attachFileToComposer(file); });
            };
        };
    }

    function loadDraftMessage() {
        try {
            if (new URLSearchParams(location.search).get('new') === '1') takeHomeFiles();
            const homeDraftKey = 'home-chat-draft:' + currentProjectId;
            const homeDraft = sessionStorage.getItem(homeDraftKey);
            if (homeDraft && new URLSearchParams(location.search).get('new') === '1') {
                chatInput.value = homeDraft;
                sessionStorage.removeItem(homeDraftKey);
                saveDraftMessage(homeDraft);
                chatInput.dispatchEvent(new Event('input', { bubbles: true }));
                chatInput.focus();
                return;
            }
            const draftJson = localStorage.getItem('chat_draft');
            if (draftJson) {
                const draftData = JSON.parse(draftJson);
                
                // Check if draft is less than 24 hours old
                const ageInHours = (Date.now() - draftData.timestamp) / (1000 * 60 * 60);
                if (ageInHours < 24 && draftData.conversationId === (currentConversationId || '')) {
                    chatInput.value = draftData.message;
                    
                    // Show draft indicator
                    const draftIndicator = document.createElement('div');
                    draftIndicator.className = 'draft-indicator';
                    draftIndicator.innerHTML = `
                        <i class="fas fa-info-circle"></i>
                        Draft message restored
                        <button onclick="clearDraftMessage(); this.parentElement.remove();" class="clear-draft">
                            <i class="fas fa-times"></i>
                        </button>
                    `;
                    chatInput.parentElement.appendChild(draftIndicator);
                    
                    setTimeout(() => {
                        if (draftIndicator.parentNode) {
                            draftIndicator.classList.add('fade-out');
                            setTimeout(() => draftIndicator.remove(), 500);
                        }
                    }, 5000);
                } else {
                    // Clear old draft
                    clearDraftMessage();
                }
            }
        } catch (e) {
            console.error('Error loading draft:', e);
        }
    }
    
    function clearDraftMessage() {
        localStorage.removeItem('chat_draft');
    }
    
    // Make clearDraftMessage available globally for onclick handler
    window.clearDraftMessage = clearDraftMessage;
    
    // Auto-save draft as user types (debounced)
    chatInput.addEventListener('input', debounce(function() {
        if (this.value.trim()) {
            saveDraftMessage(this.value);
        }
    }, 1000));
    
    // Clear draft when message is sent successfully
    const originalSendMessage = sendMessage;
    sendMessage = function(message) {
        const result = originalSendMessage(message);
        // Clear draft after successful send
        if (result !== false) {
            clearDraftMessage();
        }
        return result;
    };
    
    // Utility function for debouncing
    function debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func.apply(this, args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    }
    
    // Add event listener for beforeunload to save draft
    window.addEventListener('beforeunload', () => {
        if (chatInput.value.trim()) {
            saveDraftMessage(chatInput.value);
        }
    });
    
    // Load draft on DOMContentLoaded
    document.addEventListener('DOMContentLoaded', () => {
        setTimeout(() => {
            loadDraftMessage();
        }, 100);
    });
    
    // Test function for tool progress (for debugging)
    window.testToolProgress = function() {
        console.log('Testing tool progress indicator...');
        const progressSteps = [
            { message: "Starting extraction...", percentage: 10 },
            { message: "Analyzing data...", percentage: 40 },
            { message: "Processing results...", percentage: 70 },
            { message: "Saving to database...", percentage: 90 },
            { message: "Complete!", percentage: 100 }
        ];
        
        progressSteps.forEach((step, index) => {
            setTimeout(() => {
                console.log(`Sending progress: ${step.message} (${step.percentage}%)`);
                handleToolProgress({
                    tool_name: 'test_function',
                    message: step.message,
                    progress_percentage: step.percentage
                });
            }, index * 1000);
        });
    };
    
    // Test all animations
    // window.testAllAnimations = function() {
    //     console.log('Testing all tool animations...');
        
    //     // 1. Show tool execution indicator
    //     console.log('1. Showing tool execution indicator...');
    //     window.showToolExecutionIndicator('extract_features');
        
    //     // 2. Show function call indicator after 1 second
    //     setTimeout(() => {
    //         console.log('2. Showing function call indicator...');
    //         showFunctionCallIndicator('extract_features');
    //     }, 1000);
        
    //     // 3. Show tool progress after 2 seconds
    //     setTimeout(() => {
    //         console.log('3. Starting tool progress...');
    //         window.testToolProgress();
    //     }, 2000);
        
    //     // 4. Clean up after 8 seconds
    //     setTimeout(() => {
    //         console.log('4. Cleaning up...');
    //         document.querySelector('.tool-execution-indicator')?.remove();
    //         removeFunctionCallIndicator();
    //         document.querySelector('.tool-progress-indicator')?.remove();
    //     }, 8000);
    // };
    
    // Simple function to show a tool execution indicator
    window.showToolExecutionIndicator = function(toolName) {
        // Remove any existing indicators
        const existing = document.querySelector('.tool-execution-indicator');
        if (existing) existing.remove();
        
        const indicator = document.createElement('div');
        indicator.className = 'tool-execution-indicator';
        indicator.innerHTML = `
            <div class="tool-execution-content">
                <div class="tool-execution-spinner"></div>
                <div class="tool-execution-text">
                    <div class="tool-execution-title">Executing Tool</div>
                    <div class="tool-execution-name">${toolName || 'Processing...'}</div>
                </div>
            </div>
        `;
        
        messageContainer.appendChild(indicator);
        scrollToBottom();
        
        return indicator;
    };
    
    // Function to load conversation list
    async function loadConversations() {
        try {
            // First check path for project ID since we're in project context
            const pathProjectId = extractProjectIdFromPath();
            
            if (!pathProjectId) {
                throw new Error('No project ID found in path. Expected format: /chat/project/{id}/');
            }
            
            // Build the URL with project_id
            const url = `/api/projects/${pathProjectId}/conversations/`;
            console.log('Loading conversations for project:', pathProjectId);
            
            const response = await fetch(url);
            const conversations = await response.json();
            
            // Clear the conversation list
            conversationList.innerHTML = '';
            
            // Pinned chats lead on the chat page too. Keep the server's recency
            // order within each group, matching sidebar-chats.js on other pages.
            const orderedConversations = [
                ...conversations.filter(conversation => conversation.pinned),
                ...conversations.filter(conversation => !conversation.pinned),
            ];
            orderedConversations.forEach(conversation => {
                const conversationItem = createCompactConversationItem(conversation);
                
                // Add active class if this is the current conversation
                if (conversation.id === currentConversationId) {
                    conversationItem.classList.add('active');
                }
                
                // Add click handler
                conversationItem.addEventListener('click', () => {
                    loadConversation(conversation.id);
                });
                
                // Add delete handler — absent on a teammate's shared chat.
                const deleteBtn = conversationItem.querySelector('.delete-conversation');
                if (deleteBtn) {
                    deleteBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        deleteConversation(conversation.id);
                    });
                }
                
                conversationList.appendChild(conversationItem);
            });
            
            // If sidebar is empty, add a message
            if (conversations.length === 0) {
                const emptyMessage = document.createElement('div');
                emptyMessage.className = 'empty-conversations-message';
                emptyMessage.textContent = 'No conversations yet. Start chatting!';
                conversationList.appendChild(emptyMessage);
            }
        } catch (error) {
            console.error('Error loading conversations:', error);
        }
    }
    
    // Attachments saved on a message, in the shape addMessageToChat renders; null if none.
    function savedAttachments(message) {
        const list = message.content_if_file || message.contentIfFile;
        if (!Array.isArray(list)) return null;
        const files = list.filter((f) => f && f.name).map((f) => ({ name: f.name, type: f.type || '', url: f.url || '' }));
        return files.length ? files : null;
    }

    // Render saved messages in order; returns how many produced visible content.
    function renderHistoryMessages(list) {
        let count = 0;
        list.forEach(message => {
                // Restore every attachment (images as thumbnails, other files as chips).
                const fileData = savedAttachments(message);
                // The trail the user watched during this turn, replayed COLLAPSED above
                // the answer it produced — the live one only ever lived in the DOM, so a
                // refresh used to erase the record of what the agent did.
                // A dictated message keeps its mic on reload. addMessageToChat's 4th
                // argument is userRole, not options — so the marker is added after.
                if (message.role === 'user' && message.is_voice) {
                    const el = addMessageToChat('user', message.content || '', fileData);
                    markMessageAsVoice(el);
                    count++;
                    return;
                }
                const renderedTimeline = message.role === 'assistant' && renderAssistantTimeline(message);
                if (renderedTimeline) count++;
                if (!renderedTimeline && message.role === 'assistant' && Array.isArray(message.activity_trail) && message.activity_trail.length) {
                    renderSavedTrail(message.activity_trail, message.end_reason);
                }
                if (!renderedTimeline && message.role === 'assistant') renderSavedInlineArtifacts(message);
                if (!renderedTimeline && ((message.content && message.content.trim() !== '') || fileData)) {
                    const el = addMessageToChat(message.role, message.content || '', fileData);
                    if (message.role === 'assistant' && message.end_reason) markMessageEndReason(el, message.end_reason);
                    count++;
                }
                if (!renderedTimeline && message.role === 'assistant') renderSavedInlineArtifacts(message, true);
                // Any page preview this turn produced, rebuilt from the saved document.
                if (message.role === 'assistant' && Array.isArray(message.page_previews)) {
                    message.page_previews.forEach((p) => p && p.id && !p.kind && renderChatArtifact(p, { replay: true }));
                }
        });
        return count;
    }

    // ── Lazy history: open on the newest page, fetch older pages on scroll-up ──
    const HISTORY_PAGE = 20;
    let historyObserver = null;
    function installHistoryLoader(conversationId, oldestId, loadVersion) {
        historyObserver?.disconnect(); historyObserver = null;
        messageContainer.querySelector('.history-loader')?.remove();
        if (!oldestId) return;
        const loader = document.createElement('div');
        loader.className = 'history-loader';
        const status = document.createElement('span');
        status.textContent = 'Scroll up for earlier messages';
        const jump = document.createElement('button');
        jump.type = 'button'; jump.className = 'history-jump'; jump.textContent = 'Jump to first message';
        jump.addEventListener('click', () => loadConversation(conversationId, {all: true}));
        loader.append(status, jump);
        messageContainer.prepend(loader);
        let oldest = oldestId, loading = false;
        const loadOlder = async () => {
            if (loading || !oldest) return;
            loading = true; status.textContent = 'Loading earlier messages…';
            try {
                const response = await fetch(`/api/conversations/${conversationId}?limit=${HISTORY_PAGE}&before=${encodeURIComponent(oldest)}`);
                if (!response.ok) throw new Error('Could not load earlier messages');
                const data = await response.json();
                if (loadVersion !== conversationLoadVersion || !loader.isConnected) return;
                // Render at the end, then move the new nodes above the current history,
                // keeping the reader's place on screen.
                const before = chatMessages.scrollHeight, top = chatMessages.scrollTop;
                const tail = messageContainer.lastChild;
                renderHistoryMessages(data.messages || []);
                const added = [];
                for (let node = tail ? tail.nextSibling : messageContainer.firstChild; node; node = node.nextSibling) added.push(node);
                loader.after(...added);
                chatMessages.scrollTop = top + (chatMessages.scrollHeight - before);
                oldest = data.has_more ? data.messages?.[0]?.id : null;
                if (!oldest) { historyObserver?.disconnect(); loader.remove(); return; }
                status.textContent = 'Scroll up for earlier messages';
            } catch (error) {
                status.textContent = error.message + ' · scroll up to retry';
            } finally { loading = false; }
        };
        historyObserver = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) loadOlder(); }, {root: chatMessages, rootMargin: '200px 0px 0px 0px'});
        // Start observing after the initial scroll-to-bottom so opening a chat does not fetch.
        requestAnimationFrame(() => requestAnimationFrame(() => { if (loader.isConnected) historyObserver?.observe(loader); }));
    }

    // Function to load a specific conversation. `all` loads the full history and opens
    // at the first message; otherwise only the newest page loads.
    async function loadConversation(conversationId, {all = false} = {}) {
        window.dispatchEvent(new Event('chat-voice-stop'));
        const loadVersion = ++conversationLoadVersion;
        dictation?.cancel();
        if (socket) { socket.onclose = null; socket.close(); socket = null; isSocketConnected = false; }
        try {
            const historyUrl = `/api/conversations/${conversationId}` + (all ? '' : `?limit=${HISTORY_PAGE}`);
            const response = await fetch(historyUrl);
            console.log('[loadConversation] response status:', response.status);
            if (!response.ok) {
                console.error('[loadConversation] Failed:', response.status, await response.text());
                // A deleted chat (or one you can no longer open): start a new chat
                // instead of leaving "Loading conversation…" on screen.
                if ((response.status === 404 || response.status === 403) && loadVersion === conversationLoadVersion && currentProjectId) {
                    window.location.replace('/chat/project/' + encodeURIComponent(currentProjectId) + '?new=1');
                }
                return;
            }
            const data = await response.json();
            if (loadVersion !== conversationLoadVersion) return;
            resetStreamingState();
            currentStreamingEl = null;
            console.log('[loadConversation] got data, messages:', data.messages?.length);
            if (!data || !data.messages) {
                console.error('[loadConversation] Invalid data:', data);
                return;
            }

            // Set current conversation ID
            currentConversationId = conversationId;
            window.currentConversationId = currentConversationId;  // Sync to global
                window.dispatchEvent(new Event('chat-conversation-changed'));
            conversationLoadedViaRest = true;

            // Clear chat
            clearChatMessages();

            // Set project ID if this conversation is linked to a project
            if (data.project) {
                currentProjectId = data.project.id;
            }

            // Newest page only; older messages load as the user scrolls up.
            const rendered = renderHistoryMessages(data.messages);
            installHistoryLoader(conversationId, data.has_more ? data.messages[0]?.id : null, loadVersion);
            console.log('[loadConversation] rendered', rendered, 'messages');
            connectWebSocket();
            
            // Load files for this conversation
            loadMessageFiles(conversationId);
            
            // Mark this conversation as active in the sidebar
            document.querySelectorAll('.conversation-item').forEach(item => {
                if (item.dataset.id === conversationId) {
                    item.classList.add('active');
                } else {
                    item.classList.remove('active');
                }
            });
            
            // Update URL to reflect the loaded conversation
            const pathProjectId = extractProjectIdFromPath();
            if (pathProjectId) {
                // Use clean path format: /chat/project/:projectId/conversation/:conversationId
                const newPath = `/chat/project/${pathProjectId}/conversation/${conversationId}`;
                if (window.location.pathname !== newPath) {
                    window.history.pushState({}, '', newPath);
                }
            } else {
                const url = new URL(window.location);
                url.searchParams.set('conversation_id', conversationId);
                if (currentProjectId) {
                    url.searchParams.set('project_id', currentProjectId);
                }
                window.history.pushState({}, '', url);
            }

            // Open at the latest message, or at the very first when jumping to the start.
            if (all) { userScrolledUp = true; chatMessages.scrollTop = 0; } else { scrollToBottom(true); holdAtBottomWhileSettling(loadVersion); }
        } catch (error) {
            console.error('Error loading conversation:', error);
        } finally {
            if (loadVersion === conversationLoadVersion && !socket) connectWebSocket();
        }
    }

    // Function to set sidebar state - COMMENTED OUT: Using new sidebar.js system instead
    /*
    function setSidebarState(collapsed) {
        console.log("SIDEBAR!!!")
        const sidebar = document.getElementById('sidebar');
        
        if (collapsed) {
            sidebar.classList.remove('expanded');
            appContainer.classList.remove('sidebar-expanded');
        } else {
            sidebar.classList.add('expanded');
            appContainer.classList.add('sidebar-expanded');
        }
        
        // Store in localStorage
        localStorage.setItem('sidebar_collapsed', collapsed);
        
        // Save to server if user is logged in
        if (document.body.dataset.userAuthenticated === 'true') {
            fetch('/api/toggle-sidebar/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': getCsrfToken(),
                },
                body: JSON.stringify({ collapsed: collapsed }),
            });
        }
    }
    */

    // Close sidebar when overlay is clicked (mobile) - COMMENTED OUT: Handled by sidebar.js
    /*
    sidebarOverlay.addEventListener('click', () => {
        setSidebarState(true); // Collapse sidebar
    });
    */

    // Add a mobile toggle button - COMMENTED OUT: Handled by sidebar.js
    /*
    function addMobileToggle() {
        const mobileToggle = document.createElement('button');
        mobileToggle.className = 'mobile-sidebar-toggle';
        mobileToggle.innerHTML = '☰';
        mobileToggle.addEventListener('click', () => {
            const sidebar = document.getElementById('sidebar');
            const isCurrentlyExpanded = sidebar.classList.contains('expanded');
            setSidebarState(isCurrentlyExpanded); // Toggle sidebar state
        });
        document.body.appendChild(mobileToggle);
    }
    */

    // Call the initialization functions
    // Mobile toggle - COMMENTED OUT: Handled by sidebar.js
    /*
    if (window.innerWidth <= 768) {
        console.log("Mobile Toggle")
        addMobileToggle();
    }
    */

    // Helper function to get CSRF token
    function getCsrfToken() {
        // Try to get it from the meta tag first (Django's standard location)
        const metaToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
        if (metaToken) {
            console.log('Found CSRF token in meta tag');
            return metaToken;
        }
        
        // Then try the input field (another common location)
        const inputToken = document.querySelector('[name=csrfmiddlewaretoken]')?.value;
        if (inputToken) {
            console.log('Found CSRF token in input field');
            return inputToken;
        }
        
        // Finally try to get it from cookies
        const cookieValue = document.cookie
            .split('; ')
            .find(row => row.startsWith('csrftoken='))
            ?.split('=')[1];
        
        if (cookieValue) {
            console.log('Found CSRF token in cookies');
            return cookieValue;
        }
        
        console.error('CSRF token not found in any location');
        return '';
    }

    // Function to delete a conversation
    async function deleteConversation(conversationId) {
        if (!confirm('Are you sure you want to delete this conversation? This action cannot be undone.')) {
            return;
        }
        
        try {
            // Get CSRF token
            const csrfToken = getCsrfToken();
            
            // Send delete request
            const response = await fetch(`/api/conversations/${conversationId}/`, {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': csrfToken
                }
            });
            
            if (!response.ok) {
                throw new Error(`Server returned ${response.status}`);
            }
            
            // Remove from DOM
            const conversationItem = document.querySelector(`.conversation-item[data-id="${conversationId}"]`);
            if (conversationItem) {
                conversationItem.remove();
            }
            
            // If this was the active conversation, clear the chat
            if (currentConversationId === conversationId) {
                currentConversationId = null;
                clearChatMessages();
                chatInput.focus();
                
                // Clear URL parameter
                const url = new URL(window.location);
                url.searchParams.delete('conversation_id');
                window.history.pushState({}, '', url);
            }
            
            // Refresh conversation list
            loadConversations();
            
        } catch (error) {
            console.error('Error deleting conversation:', error);
            // Signed out: the sign-in notice already says so; "try again" would not help.
            if (window.lfgSignedOut) return;
            alert('Failed to delete conversation. Please try again.');
        }
    }

    // Helper function to format timestamps
    function formatTimestamp(date) {
        const now = new Date();
        const diff = now - date;
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const days = Math.floor(hours / 24);
        
        if (hours < 1) return 'Just now';
        if (hours < 24) return `${hours}h ago`;
        if (days < 7) return `${days}d ago`;
        
        // Format as date for older conversations
        const options = { month: 'short', day: 'numeric' };
        if (date.getFullYear() !== now.getFullYear()) {
            options.year = 'numeric';
        }
        return date.toLocaleDateString('en-US', options);
    }
    
    // Modify the function that creates conversation items to be even more compact
    function createCompactConversationItem(conversation) {
        const conversationItem = document.createElement('div');
        conversationItem.className = 'conversation-item';
        conversationItem.dataset.id = conversation.id;
        
        // Preserve the complete title; the shared rail clamps it to two lines.
        const title = conversation.title || 'Untitled chat';
        conversationItem.setAttribute('tabindex', '0');
        conversationItem.setAttribute('role', 'link');
        conversationItem.setAttribute('aria-label', title);
        conversationItem.addEventListener('keydown', (event) => {
            if (event.target === conversationItem && event.key === 'Enter') {
                event.preventDefault(); conversationItem.click();
            }
        });

        // Format timestamp
        const timestamp = conversation.created_at ? new Date(conversation.created_at) : new Date();
        const timeStr = formatTimestamp(timestamp);
        
        // A teammate's chat (only ever listed when the project shares chat history)
        // is labelled with its author and is read-only — no delete button, since
        // only the author may delete their own conversation.
        const isMine = conversation.is_mine !== false;
        const author = (conversation.author || 'Teammate').trim();
        const authorWords = author.split(/\s+/).filter(Boolean);
        const authorInitials = authorWords.length ? (Array.from(authorWords[0])[0] + (authorWords.length > 1 ? Array.from(authorWords[authorWords.length - 1])[0] : '')).toUpperCase() : '?';
        if (!isMine) conversationItem.setAttribute('aria-label', title + ' — ' + author);

        const esc = (v) => String(v == null ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        // Pin + delete, matching the rail on every other page — the same list should
        // not be a different component depending on which page you're standing on.
        const pinned = !!conversation.pinned;
        if (pinned) conversationItem.classList.add('is-pinned');
        conversationItem.innerHTML = `
            <div class="conversation-title" title="${esc(conversation.title)}${isMine ? '' : ' — ' + esc(author)}">${esc(title)}</div>
            ${isMine
                ? '<button class="conversation-pin" title="' + (pinned ? 'Unpin' : 'Pin to top') + '" data-pin="' + esc(conversation.id) + '" data-pinned="' + (pinned ? '1' : '') + '"><i class="fas fa-thumbtack"></i></button>'
                  + '<button class="delete-conversation" title="Delete"><i class="fas fa-trash"></i></button>'
                : '<span class="conversation-author" title="' + esc(author) + "'s chat (read-only)\">" + esc(authorInitials) + '</span>'}
        `;
        const pinBtn = conversationItem.querySelector('[data-pin]');
        if (pinBtn) {
            pinBtn.addEventListener('click', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();   // must not also open the chat
                pinBtn.disabled = true;
                fetch('/api/conversations/' + conversation.id + '/pin', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ pinned: !pinned }),
                }).then((r) => r.json())
                  .then((j) => { if (j && j.ok) loadConversations(); else pinBtn.disabled = false; })
                  .catch(() => { pinBtn.disabled = false; });
            });
        }
        if (!isMine) conversationItem.classList.add('conversation-shared');

        return conversationItem;
    }

    // Add a test function to simulate a notification for debugging purposes
    window.testNotification = function(type) {
        console.log('Manually triggering notification test...');
        const notificationType = type || 'features';
        
        // Create a fake notification data object
        const fakeNotificationData = {
            type: 'ai_chunk',
            chunk: '',
            is_final: false,
            is_notification: true,
            notification_type: notificationType
        };
        
        // Process it through the normal handler
        console.log('Simulating notification with data:', fakeNotificationData);
        handleAIChunk(fakeNotificationData);
    };

    // Add a test function to simulate function call indicators for debugging
    window.testFunctionCall = function(functionName) {
        console.log('Testing function call indicator for:', functionName);
        
        const validFunctions = ['extract_features', 'extract_personas', 'get_features', 'get_personas', 'execute_command', 'start_server', 'save_implementation'];
        const fn = validFunctions.includes(functionName) ? functionName : validFunctions[0];
        
        // Add a simulated assistant message first
        if (!getLastAssistantMessage()) {
            addMessageToChat('assistant', `I'll extract the key information from our conversation. Let me call the ${fn} function to process this data.`);
        }
        
        // Add the separator that would normally appear right after the function mention
        const separator = document.createElement('div');
        separator.className = 'function-call-separator';
        separator.innerHTML = `<div class="separator-line"></div>
                              <div class="separator-text">Calling function: ${fn}</div>
                              <div class="separator-line"></div>`;
        messageContainer.appendChild(separator);
        
        // Show the function call indicator
        showFunctionCallIndicator(fn);
        
        // After a delay, show the success message
        setTimeout(() => {
            const type = fn.includes('features') ? 'features' : 'personas';
            
            // Add a simulated response message
            setTimeout(() => {
                if (fn === 'extract_features') {
                    addMessageToChat('assistant', 'I\'ve successfully extracted and saved the features. You can view them in the artifacts panel.');
                } else if (fn === 'extract_personas') {
                    addMessageToChat('assistant', 'I\'ve successfully identified and saved the personas. You can view them in the artifacts panel.');
                } else {
                    addMessageToChat('assistant', 'I\'ve successfully retrieved the data. You can view it in the artifacts panel.');
                }
            }, 1000);
        }, 3000);
    };

    // Add a helper function to force open the artifacts panel
    window.forceOpenArtifactsPanel = function(tabType) {
        console.log('Force opening artifacts panel with tab:', tabType);
        
        // First try using the API if available
        if (window.ArtifactsPanel && typeof window.ArtifactsPanel.toggle === 'function') {
            window.ArtifactsPanel.toggle(true);
        }
        
        // Then try direct DOM manipulation
        const panel = document.getElementById('artifacts-panel');
        const appContainer = document.querySelector('.app-container');
        const button = document.getElementById('artifacts-button');
        
        if (panel && appContainer) {
            panel.classList.add('expanded');
            appContainer.classList.add('artifacts-expanded');
            if (button) button.classList.add('active');
        }
        
        // Then try to switch to the correct tab
        if (window.switchTab && tabType) {
            setTimeout(() => {
                window.switchTab(tabType);
                
                // Try to load the content based on the tab type
                if (window.ArtifactsLoader) {
                    const projectId = currentProjectId || extractProjectIdFromPath();
                    
                    if (projectId) {
                        if (tabType === 'features' && typeof window.ArtifactsLoader.loadFeatures === 'function') {
                            window.ArtifactsLoader.loadFeatures(projectId);
                        } else if (tabType === 'personas' && typeof window.ArtifactsLoader.loadPersonas === 'function') {
                            window.ArtifactsLoader.loadPersonas(projectId);
                        } else if (tabType === 'prd' && typeof window.ArtifactsLoader.loadFileBrowser === 'function') {
                            // Load file browser for PRD
                            window.ArtifactsLoader.loadFileBrowser(projectId);
                        } else if (tabType === 'implementation' && typeof window.ArtifactsLoader.loadFileBrowser === 'function') {
                            // Load file browser for Implementation
                            window.ArtifactsLoader.loadFileBrowser(projectId);
                        }
                    }
                }
            }, 100); // Small delay to ensure panel is open first
        }
    };

    /**
     * Test function to demonstrate notification styles
     * This can be called from the console with: testNotifications()
     */
    function testNotifications() {
        console.log('Testing notification indicators');
        
        // Test default function call indicator
        showFunctionCallIndicator('test_function');
        
        // Test function call for features
        setTimeout(() => {
            const featuresElement = document.createElement('div');
            featuresElement.className = 'function-features';
            document.querySelector('.messages').appendChild(featuresElement);
            
            showFunctionCallIndicator('extract_features', 'features');
        }, 1000);
        
        // Test function call for personas
        setTimeout(() => {
            const personasElement = document.createElement('div');
            personasElement.className = 'function-personas';
            document.querySelector('.messages').appendChild(personasElement);
            
            showFunctionCallIndicator('extract_personas', 'personas');
        }, 2000);
        
        // Test success notification
        setTimeout(() => {
            showFunctionCallSuccess('test_function');
        }, 3000);
        
        // Test success notification for features
        setTimeout(() => {
            showFunctionCallSuccess('extract_features', 'features');
        }, 4000);
        
        // Test success notification for personas
        setTimeout(() => {
            showFunctionCallSuccess('extract_personas', 'personas');
        }, 5000);
        
        // Test mini indicators
        setTimeout(() => {
            addFunctionCallMiniIndicator('test_function');
        }, 6000);
        
        setTimeout(() => {
            addFunctionCallMiniIndicator('extract_features', 'features');
        }, 6500);
        
        setTimeout(() => {
            addFunctionCallMiniIndicator('extract_personas', 'personas');
        }, 7000);
        
        console.log('All notification tests queued');
    }

    // Expose the test function globally
    window.testNotifications = testNotifications;

    // Function to load message files
    async function loadMessageFiles(conversationId) {
        try {
            const response = await fetch(`/api/conversations/${conversationId}/files/`);
            const files = await response.json();
            
            // Clear existing message files
            const messageFilesContainer = document.getElementById('message-files');
            if (!messageFilesContainer) {
                console.warn('[Chat] message-files container not found');
                return;
            }
            messageFilesContainer.innerHTML = '';
            
            // Add message files to the container
            files.forEach(file => {
                const fileItem = document.createElement('div');
                fileItem.className = 'message-file';
                fileItem.textContent = file.name;
                
                // Add click handler to download the file
                fileItem.addEventListener('click', () => {
                    downloadFile(file.url);
                });
                
                messageFilesContainer.appendChild(fileItem);
            });
        } catch (error) {
            console.error('Error loading message files:', error);
        }
    }

    // Function to download a file
    function downloadFile(fileUrl) {
        // Implement the logic to download the file from the given URL
        console.log('Downloading file:', fileUrl);
    }

    // Add a function to test the file upload API directly for debugging
    window.testFileUpload = async function(conversationId) {
        // Create a simple test file
        const blob = new Blob(['Test file content'], { type: 'text/plain' });
        const file = new File([blob], 'test-upload.txt', { type: 'text/plain' });
        
        console.log('Starting test upload with file:', file);
        console.log('Using conversation ID:', conversationId);
        
        try {
            const result = await uploadFileToServer(file, conversationId);
            console.log('Test upload successful:', result);
            alert(`Test upload successful! File ID: ${result.id}`);
            return result;
        } catch (error) {
            console.error('Test upload failed:', error);
            alert(`Test upload failed: ${error.message}`);
        }
    };
    
    // Function to load agent settings including turbo mode
    async function loadAgentSettings() {
        try {
            const response = await fetch('/accounts/agent-settings', {
                method: 'GET',
                headers: {
                    'X-CSRFToken': getCsrfToken(),
                }
            });
            
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    // Set turbo mode toggle state
                    const turboModeToggle = document.getElementById('turbo-mode-toggle');
                    if (turboModeToggle) {
                        turboModeToggle.checked = data.turbo_mode;
                        console.log('Turbo mode loaded:', data.turbo_mode);
                        
                        // Update role dropdown visibility based on turbo mode
                        updateRoleDropdownVisibility(data.turbo_mode);
                        updateArtifactsForInstantMode(data.turbo_mode);
                    }
                    
                    // Set role dropdown value if not in turbo mode
                    if (!data.turbo_mode && data.agent_role) {
                        if (typeof setCustomDropdownValue === 'function') {
                            setCustomDropdownValue('role-dropdown', data.agent_role);
                        } else {
                            // Fallback for old select dropdown
                            const roleDropdown = document.getElementById('role-dropdown');
                            if (roleDropdown && roleDropdown.tagName === 'SELECT') {
                                roleDropdown.value = data.agent_role;
                            }
                        }
                    }
                }
            }
        } catch (error) {
            console.error('Error loading agent settings:', error);
        }
    }
    
    // Function to update role dropdown visibility based on turbo mode
    function updateRoleDropdownVisibility(turboModeEnabled) {
        // For custom dropdown wrapper
        const roleDropdownWrapper = document.getElementById('role-dropdown-wrapper');
        if (roleDropdownWrapper) {
            roleDropdownWrapper.style.display = turboModeEnabled ? 'none' : 'block';
        } else {
            // Fallback for old select dropdown
            const roleDropdown = document.getElementById('role-dropdown');
            if (roleDropdown) {
                roleDropdown.style.display = turboModeEnabled ? 'none' : 'block';
            }
        }
    }
    
    // Add event listener for turbo mode toggle
    const turboModeToggle = document.getElementById('turbo-mode-toggle');
    if (turboModeToggle) {
        turboModeToggle.addEventListener('change', function() {
            const isEnabled = this.checked;
            console.log('Turbo mode toggled:', isEnabled);
            
            // Update role dropdown visibility
            updateRoleDropdownVisibility(isEnabled);
            updateArtifactsForInstantMode(isEnabled);
        });
    }
    updateArtifactsForInstantMode(isInstantModeEnabled());
    
    /** Put a small "Voice message" line above a message bubble's text. */

    // ── Interrupted / stalled turns ──────────────────────────────────────────
    // A reply that stopped short used to be indistinguishable from a finished one:
    // the row was saved the same way either way, so a half-thought looked like an
    // answer. Shown ONLY when the turn did not end normally — a complete turn gets
    // no badge at all.
    const END_REASON_LABEL = {
        disconnect: { icon: 'fa-plug-circle-xmark', text: 'Interrupted — the connection dropped while the agent was working.' },
        timeout: { icon: 'fa-hourglass-end', text: 'Interrupted — the agent stopped responding and the turn timed out.' },
        stopped: { icon: 'fa-circle-stop', text: 'You stopped this reply.' },
        stalled: { icon: 'fa-circle-pause', text: 'The agent described its next step but never took it.' },
        error: { icon: 'fa-triangle-exclamation', text: 'This turn ended with an error.' },
    };
    function markMessageEndReason(messageEl, reason) {
        if (!messageEl || !reason || reason === 'complete') return;
        const info = END_REASON_LABEL[reason];
        if (!info) return;
        const content = messageEl.querySelector('.message-content') || messageEl;
        if (!content || content.querySelector('.message-end-reason')) return;
        const bar = document.createElement('div');
        bar.className = 'message-end-reason';
        // "stopped" was the user's own doing — offering to continue is the point.
        // An error is worth retrying too. A dropped connection: pick up where it left off.
        const btn = '<button type="button" class="message-continue-btn">Continue</button>';
        bar.innerHTML = '<i class="fas ' + info.icon + '"></i><span>' + info.text + '</span>' + btn;
        bar.querySelector('.message-continue-btn').addEventListener('click', function () {
            bar.remove();
            if (typeof sendMessage === 'function') sendMessage('Continue from where you stopped.');
        });
        content.appendChild(bar);
    }

    function markMessageAsVoice(messageEl) {
        if (!messageEl) return;
        const content = messageEl.querySelector('.message-content') || messageEl;
        if (!content || content.querySelector('.message-audio-header')) return;
        const tag = document.createElement('div');
        tag.className = 'message-audio-header';
        tag.innerHTML = '<i class="fas fa-microphone"></i> Voice message';
        content.insertBefore(tag, content.firstChild);
    }

    // Helper function to format file size
    function formatFileSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        else if (bytes < 1048576) return Math.round(bytes / 1024) + ' KB';
        else return Math.round(bytes / 1048576) + ' MB';
    }
    
    // Helper function to extract audio transcription from AI response
    function extractAudioTranscription(content) {
        // Match pattern: [Audio Transcription of filename]: transcribed text
        // Look for the transcription pattern and capture everything after it
        const match = content.match(/\[Audio Transcription of [^\]]+\]:\s*\n*(.+?)$/s);
        if (match && match[1]) {
            // Extract just the transcribed text, stopping at the next paragraph or end
            const transcribedText = match[1].split(/\n\n/)[0].trim();
            console.log('Extracted transcription:', transcribedText);
            return transcribedText;
        }
        console.log('No transcription found in:', content);
        return null;
    }
    
    // Helper function to get current user role
    function getCurrentUserRole() {
        const roleDropdown = document.querySelector('#role-dropdown-wrapper .custom-dropdown-item.selected');
        return roleDropdown ? roleDropdown.dataset.value : 'product_analyst';
    }
    
    // @ Mention picker
    // One panel for everything you can reference: type "@" and keep typing to
    // search documents inline; Ticket and Preview sit at the top as commands.
    // A picked document becomes a chip above the input (window.mentionedFiles),
    // not raw "[@Name](file:id)" text. sendMessage turns the chips back into
    // those references, which is the form the agent reads.
    let mentionFetchSeq = 0;
    let mentionFetchTimer = null;
    let mentionLoading = false;
    let mentionQuery = '';

    function ensureMentionDropdown() {
        if (!mentionDropdown) {
            mentionDropdown = document.createElement('div');
            mentionDropdown.className = 'mention-dropdown';
            mentionDropdown.setAttribute('role', 'listbox');
            mentionDropdown.addEventListener('mousedown', function (e) { e.preventDefault(); });
            document.body.appendChild(mentionDropdown);
        }
        const anchor = document.getElementById('chat-input-box') || chatInput;
        const rect = anchor.getBoundingClientRect();
        mentionDropdown.style.left = Math.max(8, rect.left) + 'px';
        mentionDropdown.style.width = Math.min(440, Math.max(280, rect.width)) + 'px';
        mentionDropdown.style.bottom = (window.innerHeight - rect.top + 8) + 'px';
    }

    function escapeHtmlSafe(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c];
        });
    }

    function highlightMatch(text, q) {
        const safe = escapeHtmlSafe(text);
        if (!q) return safe;
        const i = String(text).toLowerCase().indexOf(q.toLowerCase());
        if (i < 0) return safe;
        return escapeHtmlSafe(text.slice(0, i)) + '<mark>' + escapeHtmlSafe(text.slice(i, i + q.length)) + '</mark>' + escapeHtmlSafe(text.slice(i + q.length));
    }

    function relativeTime(iso) {
        const t = Date.parse(iso || '');
        if (!t) return '';
        const mins = Math.round((Date.now() - t) / 60000);
        if (mins < 1) return 'just now';
        if (mins < 60) return mins + 'm ago';
        const hrs = Math.round(mins / 60);
        if (hrs < 24) return hrs + 'h ago';
        const days = Math.round(hrs / 24);
        if (days < 30) return days + 'd ago';
        return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    }

    // Render sections of rows; `items` across sections form one keyboard list.
    function renderMentionPanel(sections, emptyText) {
        if (!mentionDropdown) return;
        const flat = [];
        let html = '';
        sections.forEach(function (sec) {
            if (!sec.rows.length && !sec.note) return;
            html += '<div class="mention-section">' + escapeHtmlSafe(sec.title) + '</div>';
            sec.rows.forEach(function (row) {
                const idx = flat.length;
                flat.push(row.item);
                html += '<div class="mention-item' + (idx === selectedMentionIndex ? ' is-active' : '') + '" role="option" data-idx="' + idx + '">' +
                    '<span class="mention-icon"><i class="fas ' + row.icon + '"></i></span>' +
                    '<span class="mention-main"><span class="mention-name">' + row.name + '</span>' +
                    (row.sub ? '<span class="mention-sub">' + row.sub + '</span>' : '') + '</span>' +
                    (row.meta ? '<span class="mention-meta">' + row.meta + '</span>' : '') +
                    '</div>';
            });
            if (sec.note) html += '<div class="mention-note">' + escapeHtmlSafe(sec.note) + '</div>';
        });
        if (!flat.length && !html) html = '<div class="mention-note">' + escapeHtmlSafe(emptyText || 'Nothing found') + '</div>';
        html += '<div class="mention-footer"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> add</span><span><kbd>esc</kbd> close</span></div>';
        mentionDropdown.innerHTML = html;
        mentionDropdown.querySelectorAll('.mention-item').forEach(function (el) {
            const idx = Number(el.dataset.idx);
            el.addEventListener('click', function () { selectActiveMention(flat[idx]); });
            el.addEventListener('mousemove', function () {
                if (selectedMentionIndex !== idx) { selectedMentionIndex = idx; updateMentionSelection(); }
            });
        });
        mentionDropdown.style.display = 'block';
        return flat;
    }

    function updateMentionSelection() {
        if (!mentionDropdown) return;
        mentionDropdown.querySelectorAll('.mention-item').forEach(function (el) {
            const on = Number(el.dataset.idx) === selectedMentionIndex;
            el.classList.toggle('is-active', on);
            if (on) el.scrollIntoView({ block: 'nearest' });
        });
    }

    // Debounced, race-safe document search shared by the "@" and "@file" modes.
    function queueFileSearch(q, render) {
        mentionQuery = q || '';
        clearTimeout(mentionFetchTimer);
        mentionLoading = true;
        render();
        const seq = ++mentionFetchSeq;
        mentionFetchTimer = setTimeout(async function () {
            if (!currentProjectId) { mentionLoading = false; render(); return; }
            try {
                const url = `/projects/${currentProjectId}/api/files/mentions?q=${encodeURIComponent(mentionQuery)}`;
                const response = await fetch(url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
                if (!response.ok) throw new Error('HTTP ' + response.status);
                const data = await response.json();
                if (seq !== mentionFetchSeq) return;
                mentionFiles = (data.files || []).filter(function (f) { return !(window.mentionedFiles || {})[f.id]; });
            } catch (error) {
                if (seq !== mentionFetchSeq) return;
                console.error('Error fetching mention files:', error);
                mentionFiles = [];
            }
            mentionLoading = false;
            if (mentionDropdown && mentionDropdown.style.display !== 'none') render();
        }, 120);
    }

    function fileRows(q) {
        return mentionFiles.map(function (f) {
            return {
                item: { kind: 'file', file: f },
                icon: 'fa-file-lines',
                name: highlightMatch(f.name, q),
                meta: escapeHtmlSafe([f.kind, relativeTime(f.updated_at)].filter(Boolean).join(' · ')),
            };
        });
    }

    // Bare "@query": commands that match, then documents matching the query.
    function showAtMenu(partial) {
        ensureMentionDropdown();
        const q = partial || '';
        const commands = [
            { kind: 'cmd', key: 'ticket', icon: 'fa-ticket', title: 'Ticket', desc: 'Ask about a ticket and load its branch' },
            { kind: 'cmd', key: 'preview', icon: 'fa-display', title: 'Preview', desc: 'Control the live preview' },
        ].filter(function (m) { return !q || m.key.indexOf(q.toLowerCase()) === 0; });
        selectedMentionIndex = 0;
        const render = function () {
            const files = fileRows(q);
            mentionMenuItems = renderMentionPanel([
                { title: 'Documents', rows: files, note: mentionLoading && !files.length ? 'Searching…' : (!files.length ? (q ? 'No documents match “' + q + '”' : 'No documents yet') : '') },
                { title: 'Commands', rows: commands.map(function (m) { return { item: m, icon: m.icon, name: escapeHtmlSafe(m.title), sub: escapeHtmlSafe(m.desc) }; }) },
            ]) || [];
            if (selectedMentionIndex >= mentionMenuItems.length) { selectedMentionIndex = Math.max(0, mentionMenuItems.length - 1); updateMentionSelection(); }
        };
        queueFileSearch(q, render);
    }

    // "@file…" (kept for old habits and the "Files" command): documents only.
    function showMentionDropdown(searchQuery) {
        ensureMentionDropdown();
        selectedMentionIndex = 0;
        const q = searchQuery || '';
        queueFileSearch(q, function () {
            const files = fileRows(q);
            renderMentionPanel([{ title: 'Documents', rows: files, note: mentionLoading && !files.length ? 'Searching…' : (!files.length ? 'No documents match' : '') }]);
        });
    }

    function showTicketDropdown(searchQuery) {
        ensureMentionDropdown();
        fetchMentionTickets(searchQuery);
    }

    async function fetchMentionTickets(searchQuery) {
        if (!currentProjectId) return;
        const seq = ++mentionFetchSeq;
        try {
            const url = `/api/projects/${currentProjectId}/ticket-mentions?q=${encodeURIComponent(searchQuery || '')}`;
            const response = await fetch(url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const data = await response.json();
            if (seq !== mentionFetchSeq) return;
            mentionTickets = data.tickets || [];
            selectedMentionIndex = 0;
            renderMentionPanel([{
                title: 'Tickets',
                rows: mentionTickets.map(function (t) {
                    return { item: t, icon: 'fa-ticket', name: highlightMatch(t.label || t.name || '', searchQuery || ''), meta: escapeHtmlSafe(t.status || '') };
                }),
            }], 'No tickets match');
        } catch (error) {
            console.error('Error fetching mention tickets:', error);
            hideMentionDropdown();
        }
    }

    // Selecting a command → replace the partial with its trigger.
    function selectMentionMenu(item) {
        if (item && item.kind === 'file') return selectMentionFile(item.file);
        const cursorPosition = chatInput.selectionStart;
        const before = chatInput.value.substring(0, mentionStartIndex);
        const after = chatInput.value.substring(cursorPosition);
        const trigger = item.key === 'ticket' ? '@ticket' : '@preview ';
        chatInput.value = before + trigger + after;
        const pos = before.length + trigger.length;
        chatInput.setSelectionRange(pos, pos);
        hideMentionDropdown();
        chatInput.focus();
        chatInput.dispatchEvent(new Event('input')); // re-trigger → opens the ticket picker
    }

    // Selecting a ticket → insert a token + stash it for the send payload.
    function selectMentionTicket(t) {
        if (!t) return;
        const cursorPosition = chatInput.selectionStart;
        const before = chatInput.value.substring(0, mentionStartIndex);
        const after = chatInput.value.substring(cursorPosition);
        const token = '@ticket:' + (t.ticketKey || t.id);
        chatInput.value = before + token + ' ' + after;
        const pos = before.length + token.length + 1;
        chatInput.setSelectionRange(pos, pos);
        if (!window.mentionedTickets) window.mentionedTickets = {};
        window.mentionedTickets[t.ticketKey || t.id] = { id: t.id, key: t.ticketKey || '', name: t.name, branch: t.branch };
        hideMentionDropdown();
        chatInput.focus();
        chatInput.dispatchEvent(new Event('input'));
    }

    function hideMentionDropdown() {
        clearTimeout(mentionFetchTimer);
        mentionFetchSeq++;
        mentionLoading = false;
        if (mentionDropdown) {
            mentionDropdown.style.display = 'none';
            mentionFiles = [];
            mentionTickets = [];
            mentionMenuItems = [];
            selectedMentionIndex = 0;
        }
    }

    // ── Document chips in the composer ─────────────────────────────────────
    function renderMentionChips() {
        const box = document.getElementById('chat-input-box');
        if (!box) return;
        const files = Object.values(window.mentionedFiles || {});
        let row = box.querySelector('.input-mention-chips');
        if (!files.length) { if (row) row.remove(); return; }
        if (!row) {
            row = document.createElement('div');
            row.className = 'input-mention-chips';
            row.setAttribute('role', 'group');
            row.setAttribute('aria-label', 'Referenced documents');
            box.insertBefore(row, chatInput);
        }
        row.innerHTML = files.map(function (f) {
            return '<span class="mention-chip" data-file-id="' + escapeHtmlSafe(f.id) + '" title="' + escapeHtmlSafe(f.name) + '">' +
                '<i class="fas fa-file-lines" aria-hidden="true"></i><span class="mention-chip-name">' + escapeHtmlSafe(f.name) + '</span>' +
                '<button type="button" class="mention-chip-remove" aria-label="Remove ' + escapeHtmlSafe(f.name) + '">&times;</button></span>';
        }).join('');
        row.querySelectorAll('.mention-chip-remove').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const id = btn.parentElement.dataset.fileId;
                if (window.mentionedFiles) delete window.mentionedFiles[id];
                renderMentionChips();
                chatInput.focus();
            });
        });
    }

    function addMentionChip(file) {
        if (!file || !file.id) return;
        if (!window.mentionedFiles) window.mentionedFiles = {};
        window.mentionedFiles[file.id] = { id: file.id, name: file.name || 'Document', type: file.type || '' };
        renderMentionChips();
    }

    // Text like "[@Name](file:id)" — pasted, restored, or inserted by another
    // feature (e.g. "Add to chat") — becomes a chip instead of raw markup.
    const FILE_REF_RE = /\[@([^\]\n]+)\]\(file:([A-Za-z0-9-]+)\)/g;
    function absorbFileReferences() {
        if (!FILE_REF_RE.test(chatInput.value)) return false;
        FILE_REF_RE.lastIndex = 0;
        const caret = chatInput.selectionStart;
        let removedBeforeCaret = 0;
        const next = chatInput.value.replace(FILE_REF_RE, function (match, name, id, offset) {
            addMentionChip({ id: id, name: name });
            if (offset < caret) removedBeforeCaret += match.length;
            return '';
        }).replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n');
        chatInput.value = next.replace(/\s+$/, next.trim() ? '' : '');
        const pos = Math.max(0, Math.min(chatInput.value.length, caret - removedBeforeCaret));
        chatInput.setSelectionRange(pos, pos);
        return true;
    }

    // Called by sendMessage: chips → references the agent reads, then clear.
    function takeMentionReferences(message) {
        const files = Object.values(window.mentionedFiles || {});
        if (!files.length) return message;
        const refs = files.map(function (f) {
            return '[@' + String(f.name || 'Document').replace(/[\[\]\n]/g, ' ').trim() + '](file:' + f.id + ')';
        }).join(' ');
        const box = document.getElementById('chat-input-box');
        const row = box && box.querySelector('.input-mention-chips');
        if (row) row.remove();
        return [message, refs].filter(Boolean).join('\n\n');
    }
    window.hasMentionChips = function () { return Object.keys(window.mentionedFiles || {}).length > 0; };

    document.addEventListener('lfg-file-chat-drop', event => {
        mentionStartIndex = chatInput.selectionStart ?? chatInput.value.length;
        void selectMentionFile(event.detail, { keepText: true });
    });

    // "Add to chat" from a document selection (doc-editor.js): detail.text is a
    // quote ending in "— from [@Title](file:<id>)". The quote goes into the draft and
    // the document becomes a chip; sendMessage turns the chip back into the reference
    // the agent reads. The user types their question after the quote.
    document.addEventListener('lfg-chat-insert', event => {
        const { text, file } = event.detail || {};
        if (!text) return;
        const quote = String(text)
            .replace(/\n*\u2014\s*from\s*\[@[^\]\n]+\]\(file:[A-Za-z0-9-]+\)\s*$/, '')
            .replace(/\s+$/, '') + '\n\n';
        const draft = chatInput.value.replace(/\s+$/, '');
        chatInput.value = (draft ? draft + '\n\n' : '') + quote;
        if (file && file.id) addMentionChip({ id: file.id, name: file.name, type: file.type });
        chatInput.dispatchEvent(new Event('input'));
        chatInput.focus();
        chatInput.setSelectionRange(chatInput.value.length, chatInput.value.length);
    });

    function selectMentionFile(file, opts) {
        if (!file) return;
        if (!(opts && opts.keepText)) {
            // Drop the "@query" the user typed; the chip replaces it.
            const cursorPosition = chatInput.selectionStart;
            const before = chatInput.value.substring(0, mentionStartIndex);
            const after = chatInput.value.substring(cursorPosition);
            chatInput.value = before + after.replace(/^ /, before.endsWith(' ') || !before ? '' : ' ');
            chatInput.setSelectionRange(before.length, before.length);
        }
        addMentionChip(file);
        hideMentionDropdown();
        chatInput.dispatchEvent(new Event('input'));
        chatInput.focus();
    }

    // Chips inside a sent message open the document in the Docs tab.
    document.addEventListener('click', function (e) {
        const chip = e.target.closest && e.target.closest('.msg-file-chip');
        if (!chip) return;
        const id = chip.dataset.fileId, name = chip.dataset.fileName || chip.textContent.trim();
        if (window.ArtifactsPanel && typeof window.ArtifactsPanel.open === 'function') window.ArtifactsPanel.open();
        if (typeof window.viewFileContent === 'function') window.viewFileContent(id, name);
    });
    
    // Function to show token exhausted popup dynamically
    function showTokenExhaustedPopup() {
        // Check if popup already exists
        if (document.getElementById('dynamic-tokens-exhausted-popup')) {
            return;
        }
        
        // Get user tier info from window or default values
        const isFreeTier = window.isFreeTier !== undefined ? window.isFreeTier : true;
        
        const popup = document.createElement('div');
        popup.id = 'dynamic-tokens-exhausted-popup';
        popup.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0, 0, 0, 0.8); display: flex; align-items: center; justify-content: center; z-index: 10000;';
        
        popup.innerHTML = `
            <div style="background: #1f2937; border-radius: 12px; padding: 2rem; max-width: 500px; width: 90%; border: 1px solid #374151; position: relative;">
                <button onclick="document.getElementById('dynamic-tokens-exhausted-popup').remove()" style="position: absolute; top: 1rem; right: 1rem; background: none; border: none; color: #9ca3af; font-size: 1.5rem; cursor: pointer;">
                    <i class="fas fa-times"></i>
                </button>
                
                <div style="text-align: center; margin-bottom: 1.5rem;">
                    <i class="fas fa-exclamation-triangle" style="font-size: 3rem; color: #f59e0b; margin-bottom: 1rem; display: block;"></i>
                    <h2 style="color: #f3f4f6; font-size: 1.5rem; margin-bottom: 0.5rem;">Token Limit Reached</h2>
                    <p style="color: #9ca3af;">You've used all your available tokens</p>
                </div>
                
                ${isFreeTier ? `
                <div style="background: #111827; padding: 1rem; border-radius: 8px; margin-bottom: 1.5rem;">
                    <p style="color: #f3f4f6; margin-bottom: 0.5rem;">You've used your 100,000 free tokens.</p>
                    <p style="color: #9ca3af;">Upgrade to Pro to continue building with AI.</p>
                </div>
                
                <div style="background: linear-gradient(135deg, #9333ea 0%, #7c3aed 100%); padding: 1rem; border-radius: 8px; margin-bottom: 1rem;">
                    <h3 style="color: #ffffff; font-size: 1rem; margin-bottom: 0.5rem;">Pro Plan - $9/month</h3>
                    <ul style="color: #e9d5ff; list-style: none; padding: 0; margin: 0;">
                        <li style="margin-bottom: 0.25rem;"><i class="fas fa-check" style="margin-right: 0.5rem;"></i> 300,000 tokens per month</li>
                        <li style="margin-bottom: 0.25rem;"><i class="fas fa-check" style="margin-right: 0.5rem;"></i> Access to all AI models</li>
                        <li><i class="fas fa-check" style="margin-right: 0.5rem;"></i> Monthly token reset</li>
                    </ul>
                </div>
                ` : `
                <div style="background: #111827; padding: 1rem; border-radius: 8px; margin-bottom: 1.5rem;">
                    <p style="color: #f3f4f6; margin-bottom: 0.5rem;">You've used your monthly quota of 300,000 tokens.</p>
                    <p style="color: #9ca3af;">Purchase additional tokens or wait for your monthly reset.</p>
                </div>
                `}
                
                <div style="display: flex; gap: 1rem;">
                    <button onclick="document.getElementById('dynamic-tokens-exhausted-popup').remove()" style="flex: 1; background: #374151; color: #f3f4f6; border: none; padding: 0.75rem; border-radius: 8px; cursor: pointer; font-size: 1rem;">
                        Close
                    </button>
                    <a href="/subscriptions/" style="flex: 1; background: #10b981; color: white; border: none; padding: 0.75rem; border-radius: 8px; cursor: pointer; font-size: 1rem; text-align: center; text-decoration: none; display: block;">
                        ${isFreeTier ? 'Upgrade to Pro' : 'Buy More Tokens'}
                    </a>
                </div>
            </div>
        `;
        
        document.body.appendChild(popup);
    }
    
    // Make it available globally
    window.showTokenExhaustedPopup = showTokenExhaustedPopup;
});
