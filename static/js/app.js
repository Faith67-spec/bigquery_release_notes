// BigQuery Release Notes Hub - Frontend Logic

document.addEventListener('DOMContentLoaded', () => {
    // Application State
    let releasesData = [];
    let currentFilterType = 'all';
    let searchQuery = '';
    let selectedUpdate = null;

    // Cache circle properties for character limit progress ring
    const progressCircle = document.getElementById('char-progress-circle');
    const radius = progressCircle.r.baseVal.value;
    const circumference = 2 * Math.PI * radius;
    
    // Set circle dash attributes
    progressCircle.style.strokeDasharray = `${circumference} ${circumference}`;
    progressCircle.style.strokeDashoffset = circumference;

    // DOM Elements
    const feedContainer = document.getElementById('feed-container');
    const searchInput = document.getElementById('search-input');
    const filterButtons = document.querySelectorAll('.filter-btn');
    const refreshBtn = document.getElementById('refresh-btn');
    const refreshIcon = document.getElementById('refresh-icon');
    const cacheTime = document.getElementById('cache-time');
    
    const loader = document.getElementById('loader');
    const emptyState = document.getElementById('empty-state');
    const errorState = document.getElementById('error-state');
    const errorMessage = document.getElementById('error-message');
    const retryBtn = document.getElementById('retry-btn');
    
    // Stats elements
    const statTotal = document.getElementById('stat-total');
    const statFeatures = document.getElementById('stat-features');
    const statIssues = document.getElementById('stat-issues');

    // Filter count elements
    const countAll = document.getElementById('count-all');
    const countFeature = document.getElementById('count-feature');
    const countChange = document.getElementById('count-change');
    const countIssue = document.getElementById('count-issue');
    const countDeprecation = document.getElementById('count-deprecation');

    // Tweet Modal Elements
    const tweetModal = document.getElementById('tweet-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const cancelTweetBtn = document.getElementById('cancel-tweet-btn');
    const submitTweetBtn = document.getElementById('submit-tweet-btn');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const charCounter = document.getElementById('char-counter');
    const charWarning = document.getElementById('char-warning');
    const modalUpdateBadge = document.getElementById('modal-update-badge');
    const modalUpdateDate = document.getElementById('modal-update-date');
    const modalUpdateSnippet = document.getElementById('modal-update-snippet');

    // Initial Fetch
    fetchReleases();
    setupEventListeners();

    // Event Listeners Configuration
    function setupEventListeners() {
        // Search Input with debounce
        let searchTimeout;
        searchInput.addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => {
                searchQuery = e.target.value.toLowerCase().trim();
                renderFeed();
            }, 200);
        });

        // Filter Category Buttons
        filterButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                filterButtons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                currentFilterType = btn.dataset.type;
                renderFeed();
            });
        });

        // Refresh Button
        refreshBtn.addEventListener('click', () => {
            fetchReleases(true);
        });

        // Error Retry Button
        retryBtn.addEventListener('click', () => {
            fetchReleases(true);
        });

        // Close Tweet Modal
        closeModalBtn.addEventListener('click', closeTweetModal);
        cancelTweetBtn.addEventListener('click', closeTweetModal);
        tweetModal.addEventListener('click', (e) => {
            if (e.target === tweetModal) closeTweetModal();
        });

        // Tweet Textarea Input Handler (Dynamic Count)
        tweetTextarea.addEventListener('input', updateCharCount);

        // Submit Tweet to Web Intent
        submitTweetBtn.addEventListener('click', publishTweet);
    }

    // API Integration: Fetch Releases
    async function fetchReleases(forceRefresh = false) {
        showLoader();
        
        // Start spinner animation
        refreshIcon.classList.add('spinning');
        refreshBtn.disabled = true;

        try {
            const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Server returned code ${response.status}`);
            }

            const payload = await response.json();
            
            if (payload.status === 'success' || payload.status === 'fallback') {
                releasesData = payload.data || [];
                
                // Update Cache Time Label
                const date = new Date(payload.cached_at * 1000);
                const timeString = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                cacheTime.textContent = `Synced: ${timeString}`;
                
                if (payload.status === 'fallback') {
                    console.warn(payload.error);
                }
                
                // Calculate Stats and Render
                updateDashboardStats();
                renderFeed();
            } else {
                throw new Error(payload.message || 'Unknown error occurred.');
            }
        } catch (error) {
            console.error('Fetch error:', error);
            showError(error.message);
        } finally {
            refreshIcon.classList.remove('spinning');
            refreshBtn.disabled = false;
        }
    }

    // Dashboard Calculations
    function updateDashboardStats() {
        let total = 0;
        let features = 0;
        let changes = 0;
        let issues = 0;
        let deprecations = 0;

        releasesData.forEach(entry => {
            entry.updates.forEach(update => {
                total++;
                const type = update.type.toLowerCase();
                if (type.includes('feature')) features++;
                else if (type.includes('change')) changes++;
                else if (type.includes('issue')) issues++;
                else if (type.includes('deprecation')) deprecations++;
            });
        });

        // UI Update
        statTotal.textContent = total;
        statFeatures.textContent = features;
        statIssues.textContent = issues;

        countAll.textContent = total;
        countFeature.textContent = features;
        countChange.textContent = changes;
        countIssue.textContent = issues;
        countDeprecation.textContent = deprecations;
    }

    // Render Timeline Feed
    function renderFeed() {
        feedContainer.innerHTML = '';
        
        const filteredGroups = [];
        
        releasesData.forEach(entry => {
            // Filter the updates in this entry
            const matchingUpdates = entry.updates.filter(update => {
                // Type Filter
                const matchesType = (currentFilterType === 'all' || 
                                     update.type.toLowerCase() === currentFilterType.toLowerCase());
                
                // Search Query Filter (Checks type name and description)
                const matchesSearch = !searchQuery || 
                                      update.content_text.toLowerCase().includes(searchQuery) ||
                                      update.type.toLowerCase().includes(searchQuery);
                
                return matchesType && matchesSearch;
            });

            if (matchingUpdates.length > 0) {
                filteredGroups.push({
                    date: entry.date,
                    url: entry.url,
                    updates: matchingUpdates
                });
            }
        });

        // Check if we have data to display
        if (filteredGroups.length === 0) {
            hideLoader();
            emptyState.classList.remove('hidden');
            return;
        }

        emptyState.classList.add('hidden');
        errorState.classList.add('hidden');

        // Build HTML
        filteredGroups.forEach(group => {
            const groupEl = document.createElement('div');
            groupEl.className = 'timeline-group';
            
            const headerEl = document.createElement('div');
            headerEl.className = 'timeline-date-header';
            headerEl.innerHTML = `
                <div class="timeline-dot"></div>
                <div class="timeline-date-text">${group.date}</div>
            `;
            groupEl.appendChild(headerEl);

            const updatesListEl = document.createElement('div');
            updatesListEl.className = 'timeline-updates';

            group.updates.forEach(update => {
                const typeClass = update.type.toLowerCase();
                const cardEl = document.createElement('div');
                cardEl.className = `update-card ${typeClass}`;
                
                // Build Card Inner HTML
                cardEl.innerHTML = `
                    <div class="card-header">
                        <span class="type-badge ${typeClass}">${update.type}</span>
                    </div>
                    <div class="card-content">
                        ${update.content_html}
                    </div>
                    <div class="card-footer">
                        <a href="${group.url}" target="_blank" rel="noopener noreferrer" class="doc-link">
                            <i data-lucide="external-link" class="footer-icon"></i> Docs Link
                        </a>
                        <div class="card-actions">
                            <button class="tweet-btn" data-id="${update.id}">
                                <i data-lucide="twitter" class="btn-icon"></i> Tweet
                            </button>
                        </div>
                    </div>
                `;
                
                // Hook up the Tweet action
                const tweetBtn = cardEl.querySelector('.tweet-btn');
                tweetBtn.addEventListener('click', () => {
                    openTweetComposer(update, group.date, group.url);
                });

                updatesListEl.appendChild(cardEl);
            });

            groupEl.appendChild(updatesListEl);
            feedContainer.appendChild(groupEl);
        });

        hideLoader();
        
        // Re-render SVG Icons via Lucide
        lucide.createIcons();
    }

    // Tweet Composer: Open and Prefill
    function openTweetComposer(update, date, url) {
        selectedUpdate = { update, date, url };

        // Prepopulate preview card details
        modalUpdateBadge.textContent = update.type;
        modalUpdateBadge.className = `preview-badge ${update.type.toLowerCase()}`;
        modalUpdateDate.textContent = date;
        modalUpdateSnippet.textContent = update.content_text;

        // Formulate smart prefilled tweet draft under 280 chars
        // Format: [BigQuery Update] Feature: Use Gemini Cloud Assist to... https://link #BigQuery #GoogleCloud
        const prefix = `[BigQuery Update] ${update.type}: `;
        const hashtags = ` #BigQuery #GoogleCloud`;
        
        // Twitter treats any URL as 23 characters for counting limits
        const urlPlaceholder = ' '.repeat(23);
        const fixedContentLength = prefix.length + urlPlaceholder.length + hashtags.length + 2; // +2 for spacing
        const maxTextSpace = 280 - fixedContentLength;

        let description = update.content_text;
        if (description.length > maxTextSpace) {
            description = description.slice(0, maxTextSpace - 3) + '...';
        }

        const initialDraft = `${prefix}${description}\n\n${url}${hashtags}`;
        tweetTextarea.value = initialDraft;

        updateCharCount();
        
        // Show Modal
        tweetModal.classList.add('active');
        tweetTextarea.focus();
    }

    function closeTweetModal() {
        tweetModal.classList.remove('active');
        selectedUpdate = null;
    }

    // Dynamic Character Limit Indicator (SVG and text)
    function updateCharCount() {
        const text = tweetTextarea.value;
        const textLength = text.length;

        // Twitter URL length adjustment: replace standard URL patterns with a 23-char count
        // For simplicity in direct counts, we count standard URL links in the string
        // but since we are copying text directly, let's calculate exact count
        const calculatedLength = getTwitterCharacterCount(text);
        
        charCounter.textContent = `${calculatedLength} / 280`;

        // Update progress circle indicator
        const percentage = Math.min((calculatedLength / 280) * 100, 100);
        const offset = circumference - (percentage / 100) * circumference;
        progressCircle.style.strokeDashoffset = offset;

        // Color shifts and warnings
        if (calculatedLength > 280) {
            progressCircle.style.stroke = 'var(--color-deprecation)';
            charCounter.classList.add('error');
            charWarning.classList.remove('hidden');
            submitTweetBtn.disabled = true;
        } else {
            charCounter.classList.remove('error');
            charWarning.classList.add('hidden');
            submitTweetBtn.disabled = false;
            
            if (calculatedLength > 260) {
                progressCircle.style.stroke = 'var(--color-issue)';
            } else {
                progressCircle.style.stroke = 'var(--accent-cyan)';
            }
        }
    }

    // Helper to calculate twitter length correctly (all links cost 23 characters)
    function getTwitterCharacterCount(text) {
        // Regex to identify URL strings
        const urlRegex = /https?:\/\/[^\s$.?#].[^\s]*/g;
        let count = text.length;
        const matches = text.match(urlRegex);
        
        if (matches) {
            matches.forEach(url => {
                count = count - url.length + 23;
            });
        }
        return count;
    }

    // Open Twitter intent window
    function publishTweet() {
        if (!selectedUpdate) return;
        
        const finalTweetText = tweetTextarea.value.trim();
        if (finalTweetText.length === 0) return;
        
        const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(finalTweetText)}`;
        window.open(intentUrl, '_blank', 'noopener,noreferrer');
        closeTweetModal();
    }

    // Status UI switches
    function showLoader() {
        loader.classList.remove('hidden');
        feedContainer.classList.add('hidden');
        emptyState.classList.add('hidden');
        errorState.classList.add('hidden');
    }

    function hideLoader() {
        loader.classList.add('hidden');
        feedContainer.classList.remove('hidden');
    }

    function showError(msg) {
        errorMessage.textContent = msg || 'Could not fetch release notes.';
        loader.classList.add('hidden');
        feedContainer.classList.add('hidden');
        emptyState.classList.add('hidden');
        errorState.classList.remove('hidden');
    }
});
