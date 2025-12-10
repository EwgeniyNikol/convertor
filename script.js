document.addEventListener('DOMContentLoaded', function() {
    const currencyService = new CurrencyService();
    
    const elements = {
        navButtons: document.querySelectorAll('.nav-btn'),
        converterPage: document.getElementById('converter-page'),
        ratesPage: document.getElementById('rates-page'),
        converterInput: document.getElementById('converter-input'),
        convertButton: document.getElementById('convert-btn'),
        conversionResult: document.getElementById('conversion-result'),
        resultPlaceholder: document.getElementById('result-placeholder'),
        quickAmount: document.getElementById('quick-amount'),
        quickFrom: document.getElementById('quick-from'),
        quickTo: document.getElementById('quick-to'),
        quickConvertButton: document.getElementById('quick-convert-btn'),
        quickResult: document.getElementById('quick-result'),
        baseCurrencySelect: document.getElementById('base-currency'),
        refreshRatesButton: document.getElementById('refresh-rates'),
        baseCurrencyDisplay: document.getElementById('base-currency-display'),
        ratesGrid: document.getElementById('rates-grid'),
        popularCurrencies: document.getElementById('popular-currencies'),
        lastUpdated: document.getElementById('last-updated'),
        notification: document.getElementById('notification')
    };
    
    let appState = {
        baseCurrency: 'RUB',
        exchangeRates: null,
        isOnline: navigator.onLine,
        updateInterval: null,
        updateCounter: 0
    };
    
    function initApp() {
        // console.log('Инициализация приложения...');
        createStatusIndicator();
        setupEventListeners();
        detectUserBaseCurrency();
        loadExchangeRates();
        populateQuickConvertSelects();
        startPeriodicUpdates();
        addDebugButton();        
        // console.log('Приложение инициализировано');
    }
    
    function createStatusIndicator() {
        const header = document.querySelector('.app-header');
        if (!header) return;
        
        const statusDiv = document.createElement('div');
        statusDiv.id = 'status-indicator';
        statusDiv.className = `status-indicator ${appState.isOnline ? 'online' : 'offline'}`;
        statusDiv.innerHTML = `
            <i class="fas ${appState.isOnline ? 'fa-wifi' : 'fa-wifi-slash'}"></i>
            <span>${appState.isOnline ? 'Онлайн' : 'Офлайн'}</span>
            <span class="update-counter" id="update-counter">0</span>
        `;
        
        header.appendChild(statusDiv);
    }
    
    function setupEventListeners() {
        elements.navButtons.forEach(button => {
            button.addEventListener('click', function() {
                switchPage(this.dataset.page);
            });
        });
        
        elements.convertButton.addEventListener('click', performConversion);
        elements.converterInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') performConversion();
        });
        
        elements.quickConvertButton.addEventListener('click', performQuickConversion);
        elements.quickAmount.addEventListener('input', performQuickConversion);
        elements.quickFrom.addEventListener('change', performQuickConversion);
        elements.quickTo.addEventListener('change', performQuickConversion);
        
        elements.baseCurrencySelect.addEventListener('change', function() {
            appState.baseCurrency = this.value;
            elements.baseCurrencyDisplay.textContent = this.value;
            loadExchangeRates();
        });
        
        elements.refreshRatesButton.addEventListener('click', function() {
            currencyService.ratesCache = null;
            loadExchangeRates();
        });
        
        document.querySelectorAll('.hint-example').forEach(example => {
            example.addEventListener('click', function() {
                elements.converterInput.value = this.textContent;
                performConversion();
            });
        });
        
        window.addEventListener('online', handleNetworkStatusChange);
        window.addEventListener('offline', handleNetworkStatusChange);
        
        document.addEventListener('click', function(event) {
            if (!event.target.closest('.notification') && 
                !event.target.closest('#debug-btn') &&
                !event.target.closest('.api-stats')) {
                hideApiStats();
            }
        });
    }
    
    function handleNetworkStatusChange() {
        appState.isOnline = navigator.onLine;
        updateStatusIndicator();
        
        if (appState.isOnline) {
            showNotification('Соединение восстановлено', 'success', 2000);
            loadExchangeRates();
        } else {
            showNotification('Потеряно соединение', 'error', 3000);
        }
    }
    
    function updateStatusIndicator() {
        const indicator = document.getElementById('status-indicator');
        if (!indicator) return;
        
        indicator.className = `status-indicator ${appState.isOnline ? 'online' : 'offline'}`;
        indicator.innerHTML = `
            <i class="fas ${appState.isOnline ? 'fa-wifi' : 'fa-wifi-slash'}"></i>
            <span>${appState.isOnline ? 'Онлайн' : 'Офлайн'}</span>
            <span class="update-counter" id="update-counter">${appState.updateCounter}</span>
        `;
    }
    
    function startPeriodicUpdates() {
        if (appState.updateInterval) {
            clearInterval(appState.updateInterval);
        }
        
        appState.updateInterval = setInterval(() => {
            if (appState.isOnline) {
                console.log('Периодическое обновление курсов...');
                loadExchangeRates(true);
            }
        }, 300000); 
    }
    
    function switchPage(pageId) {
        elements.navButtons.forEach(button => {
            button.classList.toggle('active', button.dataset.page === pageId);
        });
        
        elements.converterPage.classList.toggle('active', pageId === 'converter');
        elements.ratesPage.classList.toggle('active', pageId === 'rates');
        
        if (pageId === 'rates') {
            if (!appState.exchangeRates) {
                loadExchangeRates();
            } else {
                updateRatesPage();
            }
        }
    }
    
    function detectUserBaseCurrency() {
        const savedBaseCurrency = localStorage.getItem('baseCurrency');
        
        if (savedBaseCurrency) {
            appState.baseCurrency = savedBaseCurrency;
        } else {
            const userLanguage = navigator.language || navigator.userLanguage;
            
            if (userLanguage.includes('ru')) {
                appState.baseCurrency = 'RUB';
            } else if (userLanguage.includes('en')) {
                appState.baseCurrency = 'USD';
            } else if (userLanguage.includes('de') || userLanguage.includes('fr')) {
                appState.baseCurrency = 'EUR';
            }
            
            localStorage.setItem('baseCurrency', appState.baseCurrency);
        }
        
        elements.baseCurrencySelect.value = appState.baseCurrency;
        elements.baseCurrencyDisplay.textContent = appState.baseCurrency;
    }
        
    async function loadExchangeRates(silent = false) {
        if (!silent) {
            showNotification('Загружаем курсы валют...', 'info');
        }
        
        try {
            const data = await currencyService.getExchangeRates(appState.baseCurrency);
            appState.exchangeRates = data;
            appState.updateCounter++;
            
            updateRatesPage();
            updateQuickConversion();
            
            if (!silent) {
                const sourceMsg = data.isFallback ? ' (оффлайн данные)' : '';
                showNotification(`Курсы обновлены${sourceMsg}`, 'success', 3000);
            }
            
            updateStatusIndicator();
            
        } catch (error) {
            console.error('Ошибка загрузки курсов:', error);
            
            if (!silent) {
                showNotification('Ошибка загрузки курсов', 'error', 4000);
            }
            
            showNoDataMessage();
        }
    }
    
    function updateRatesPage() {
        if (!appState.exchangeRates) {
            showNoDataMessage();
            return;
        }
        
        const { base, rates, timestamp, source, isFallback } = appState.exchangeRates;
        
        if (elements.lastUpdated) {
            const timeText = currencyService.formatTimestamp(timestamp);
            const sourceText = isFallback ? ' (оффлайн данные)' : ` (${source})`;
            elements.lastUpdated.textContent = `Обновлено: ${timeText}${sourceText}`;
            
            if (isFallback) {
                elements.lastUpdated.classList.add('offline-data');
            } else {
                elements.lastUpdated.classList.remove('offline-data');
            }
        }
        
        elements.ratesGrid.innerHTML = '';
        
        if (!rates || Object.keys(rates).length === 0) {
            showNoDataMessage();
            return;
        }
        
        const popularCurrencies = ['USD', 'EUR', 'GBP', 'JPY', 'CNY', 'CHF', 'CAD', 'AUD'];
        const allCurrencies = Object.keys(rates).filter(c => c !== base);
        
        const popular = allCurrencies.filter(c => popularCurrencies.includes(c));
        const others = allCurrencies.filter(c => !popularCurrencies.includes(c));
        
        popular.forEach(currencyCode => {
            createRateCard(currencyCode, rates[currencyCode], true, isFallback);
        });
        
        others.forEach(currencyCode => {
            createRateCard(currencyCode, rates[currencyCode], false, isFallback);
        });
        
        if (allCurrencies.length < 3) {
            elements.ratesGrid.innerHTML += `
                <div class="limited-data-warning">
                    <i class="fas fa-info-circle"></i>
                    <p>Доступно ограниченное количество валют. Проверьте подключение.</p>
                </div>
            `;
        }
        
        updatePopularCurrencies();
    }
    
    function createRateCard(currencyCode, rate, isPopular, isFallback) {
        if (!rate) return;
        
        const currencyInfo = currencyService.getCurrencyInfo(currencyCode);
        
        let displayRate, displayFrom, displayTo;
        
        if (rate < 1) {
            displayRate = 1 / rate;
            displayFrom = currencyCode;
            displayTo = appState.baseCurrency;
        } else {
            displayRate = rate;
            displayFrom = appState.baseCurrency;
            displayTo = currencyCode;
        }
        
        const rateFormatted = currencyService.formatCurrency(displayRate, displayTo);
        
        const rateCard = document.createElement('div');
        rateCard.className = `rate-card ${isPopular ? 'popular' : ''}`;
        if (isFallback) {
            rateCard.classList.add('fallback');
        }
        
        rateCard.innerHTML = `
            <div class="currency-flag" style="background-color: ${currencyInfo.color}">
                ${currencyInfo.flag}
            </div>
            <div class="currency-info">
                <div class="currency-code">${currencyCode}</div>
                <div class="currency-name">${currencyInfo.name}</div>
                <div class="currency-rate">1 ${displayFrom} = ${rateFormatted} ${displayTo}</div>
            </div>
            <div class="rate-change">
                ${isFallback ? '<i class="fas fa-database" title="Оффлайн данные"></i>' : ''}
            </div>
        `;
        
        elements.ratesGrid.appendChild(rateCard);
    }
    
    function updatePopularCurrencies() {
        if (!appState.exchangeRates || !appState.exchangeRates.rates) {
            elements.popularCurrencies.innerHTML = '<div class="no-data-small">Нет данных</div>';
            return;
        }
        
        const { base, rates, isFallback } = appState.exchangeRates;
        const popularCodes = ['USD', 'EUR', 'GBP', 'JPY', 'CNY', 'CHF'];
        
        elements.popularCurrencies.innerHTML = '';
        
        popularCodes.forEach(currencyCode => {
            if (currencyCode === base || !rates[currencyCode]) return;
            
            const rate = rates[currencyCode];
            const currencyInfo = currencyService.getCurrencyInfo(currencyCode);
            
            let displayText;
            if (rate < 1) {
                displayText = `1 ${currencyCode} = ${currencyService.formatCurrency(1/rate, base)} ${base}`;
            } else {
                displayText = `1 ${base} = ${currencyService.formatCurrency(rate, currencyCode)} ${currencyCode}`;
            }
            
            const element = document.createElement('div');
            element.className = 'popular-currency';
            if (isFallback) {
                element.classList.add('fallback');
            }
            
            element.innerHTML = `
                <div>
                    <span class="popular-code">${currencyCode}</span>
                    <div class="currency-name-small">${currencyInfo.name}</div>
                </div>
                <div class="popular-rate">${displayText}</div>
            `;
            
            elements.popularCurrencies.appendChild(element);
        });
    }
    
    function showNoDataMessage() {
        elements.ratesGrid.innerHTML = `
            <div class="no-data">
                <i class="fas fa-database"></i>
                <h3>Нет данных о курсах валют</h3>
                <p>Попробуйте:</p>
                <ul>
                    <li>Проверить подключение к интернету</li>
                    <li>Обновить страницу</li>
                    <li>Использовать оффлайн-режим</li>
                </ul>
                <div class="action-buttons">
                    <button onclick="loadExchangeRates()" class="retry-btn">
                        <i class="fas fa-sync-alt"></i> Обновить данные
                    </button>
                    <button onclick="useOfflineData()" class="offline-btn">
                        <i class="fas fa-wifi-slash"></i> Оффлайн-режим
                    </button>
                </div>
            </div>
        `;
    }
    
    function useOfflineData() {
        const fallbackData = currencyService.getFallbackRates(appState.baseCurrency);
        appState.exchangeRates = fallbackData;
        updateRatesPage();
        showNotification('Используются оффлайн-данные', 'warning', 3000);
    }
    
    async function performConversion() {
        const query = elements.converterInput.value.trim();
        
        if (!query) {
            showNotification('Введите запрос', 'error', 2000);
            return;
        }
        
        console.log('Оригинальный запрос:', query);
        
        const parsed = currencyService.parseQuery(query);
        
        if (!parsed) {
            showNotificationWithExamples();
            return;
        }
        
        const { amount, fromCurrency, toCurrency } = parsed;
        
        elements.resultPlaceholder.innerHTML = `
            <i class="fas fa-spinner fa-spin"></i>
            <p>Конвертируем ${amount} ${fromCurrency} → ${toCurrency}</p>
        `;
        elements.conversionResult.classList.remove('show');
        
        try {
            const result = await currencyService.convertCurrency(amount, fromCurrency, toCurrency);
            displayConversionResult(result);
            
            const msg = result.isFallback ? ' (оффлайн данные)' : '';
            showNotification(`Конвертация выполнена${msg}`, 'success', 2000);
            
            saveToHistory(result);
        } catch (error) {
            console.error('Ошибка конвертации:', error);
            elements.resultPlaceholder.innerHTML = `
                <i class="fas fa-exclamation-circle"></i>
                <p>Ошибка конвертации: ${error.message}</p>
            `;
            showNotification('Ошибка конвертации', 'error', 3000);
        }
    }

    
    function displayConversionResult(result) {
        const { amount, from, to, rate, result: convertedAmount, source, isFallback } = result;
        
        const fromInfo = currencyService.getCurrencyInfo(from);
        const toInfo = currencyService.getCurrencyInfo(to);
        
        const amountFormatted = currencyService.formatCurrency(amount, from);
        const resultFormatted = currencyService.formatCurrency(convertedAmount, to);
        
        const sourceInfo = isFallback ? 
            `<div class="data-source warning"><i class="fas fa-exclamation-triangle"></i> Оффлайн-данные</div>` :
            `<div class="data-source info"><i class="fas fa-check-circle"></i> ${source}</div>`;
        
        elements.conversionResult.innerHTML = `
            <div class="conversion-amount">${resultFormatted} ${toInfo.flag}</div>
            <div class="conversion-details">
                ${amountFormatted} ${from} (${fromInfo.name}) = 
                ${resultFormatted} ${to} (${toInfo.name})
            </div>
            <div class="conversion-rate">
                Курс: 1 ${from} = ${rate.toFixed(6)} ${to}
            </div>
            ${sourceInfo}
        `;
        
        elements.resultPlaceholder.style.display = 'none';
        elements.conversionResult.classList.add('show');
    }
    
    async function performQuickConversion() {
        const amount = parseFloat(elements.quickAmount.value) || 100;
        const fromCurrency = elements.quickFrom.value;
        const toCurrency = elements.quickTo.value;
        
        if (fromCurrency === toCurrency) {
            const formatted = currencyService.formatCurrency(amount, fromCurrency);
            elements.quickResult.textContent = `${formatted} ${fromCurrency}`;
            return;
        }
        
        try {
            const result = await currencyService.convertCurrency(amount, fromCurrency, toCurrency);
            const formatted = currencyService.formatCurrency(result.result, toCurrency);
            const info = currencyService.getCurrencyInfo(toCurrency);
            
            elements.quickResult.innerHTML = `
                <span>${formatted} ${toCurrency}</span>
                <small>${info.flag} ${result.isFallback ? '<span class="offline-badge">оффлайн</span>' : ''}</small>
            `;
        } catch (error) {
            console.error('Ошибка быстрой конвертации:', error);
            elements.quickResult.textContent = 'Ошибка';
        }
    }
    
    function updateQuickConversion() {
        performQuickConversion();
    }
    
    function populateQuickConvertSelects() {
        const currencies = ['USD', 'EUR', 'RUB', 'GBP', 'JPY', 'CNY', 'CHF'];
        
        elements.quickFrom.innerHTML = '';
        elements.quickTo.innerHTML = '';
        
        currencies.forEach(code => {
            const info = currencyService.getCurrencyInfo(code);
            
            const option1 = new Option(`${code} - ${info.name}`, code);
            const option2 = new Option(`${code} - ${info.name}`, code);
            
            elements.quickFrom.add(option1);
            elements.quickTo.add(option2);
        });
        
        elements.quickFrom.value = 'USD';
        elements.quickTo.value = appState.baseCurrency === 'RUB' ? 'RUB' : 'USD';
    }
    
    function saveToHistory(result) {
        try {
            const history = JSON.parse(localStorage.getItem('conversionHistory') || '[]');
            history.unshift({
                ...result,
                timestamp: Date.now()
            });
            
            localStorage.setItem('conversionHistory', JSON.stringify(history.slice(0, 50)));
        } catch (error) {
            console.error('Ошибка сохранения истории:', error);
        }
    }
    
    function showNotification(message, type = 'info', duration = 3000) {
        const notification = elements.notification;
        notification.textContent = message;
        notification.className = `notification ${type} show`;
        
        if (duration > 0) {
            setTimeout(() => {
                notification.classList.remove('show');
            }, duration);
        }
    }
    
    function addDebugButton() {
        const debugBtn = document.createElement('button');
        debugBtn.id = 'debug-btn';
        debugBtn.innerHTML = '<i class="fas fa-bug"></i>';
        debugBtn.title = 'Статистика API';
        debugBtn.style.cssText = `
            position: fixed;
            bottom: 20px;
            left: 20px;
            width: 40px;
            height: 40px;
            border-radius: 50%;
            background: #333;
            color: white;
            border: none;
            cursor: pointer;
            z-index: 1000;
            font-size: 1.2rem;
            opacity: 0.7;
            transition: opacity 0.3s;
        `;
        
        debugBtn.onmouseenter = () => debugBtn.style.opacity = '1';
        debugBtn.onmouseleave = () => debugBtn.style.opacity = '0.7';
        debugBtn.onclick = showApiStats;
        
        document.body.appendChild(debugBtn);
    }
    
    async function showApiStats() {
        const stats = currencyService.getStats();
        const health = await currencyService.checkApiHealth();
        
        let statsHtml = `
            <div class="api-stats-header">
                <h4>📊 Статистика API</h4>
                <button onclick="hideApiStats()" class="close-stats">&times;</button>
            </div>
            <div class="api-stats-content">
                <div class="stats-section">
                    <div class="api-stats-item">Всего запросов: <strong>${stats.totalRequests}</strong></div>
                    <div class="api-stats-item ${stats.successfulRequests > 0 ? 'good' : ''}">
                        Успешных: <strong>${stats.successfulRequests}</strong>
                    </div>
                    <div class="api-stats-item ${stats.failedRequests > 0 ? 'warning' : ''}">
                        Ошибок: <strong>${stats.failedRequests}</strong>
                    </div>
                    <div class="api-stats-item">
                        Последний API: <strong>${stats.lastSuccessfulApi || 'нет'}</strong>
                    </div>
                    <div class="api-stats-item">
                        Возраст кэша: <strong>${stats.cacheAge ? Math.floor(stats.cacheAge / 1000) + ' сек' : 'нет'}</strong>
                    </div>
                </div>
                <hr>
                <div class="stats-section">
                    <h5>Состояние API:</h5>
        `;
        
        Object.entries(health).forEach(([apiName, status]) => {
            let statusClass = 'error';
            let statusText = '❌ Оффлайн';
            let statusDetails = '';
            
            if (status.status === 'healthy') {
                statusClass = 'good';
                statusText = '✅ Онлайн';
                statusDetails = ` (${status.responseTime}мс)`;
            } else if (status.status === 'unhealthy') {
                statusClass = 'warning';
                statusText = `⚠️ Ошибка ${status.statusCode}`;
            } else if (status.status === 'offline') {
                statusDetails = ` (${status.error})`;
            }
            
            statsHtml += `
                <div class="api-stats-item ${statusClass}">
                    <strong>${apiName}:</strong> ${statusText}${statusDetails}
                </div>
            `;
        });
        
        statsHtml += `
                </div>
                <div class="stats-section">
                    <button onclick="forceRefresh()" class="refresh-api-btn">
                        <i class="fas fa-sync-alt"></i> Принудительно обновить
                    </button>
                    <button onclick="clearCache()" class="clear-cache-btn">
                        <i class="fas fa-trash"></i> Очистить кэш
                    </button>
                </div>
            </div>
        `;
        
        let statsEl = document.getElementById('api-stats');
        if (!statsEl) {
            statsEl = document.createElement('div');
            statsEl.id = 'api-stats';
            statsEl.className = 'api-stats';
            document.body.appendChild(statsEl);
        }
        
        statsEl.innerHTML = statsHtml;
        statsEl.classList.add('show');
    }
    
    function hideApiStats() {
        const statsEl = document.getElementById('api-stats');
        if (statsEl) {
            statsEl.classList.remove('show');
        }
    }
    
    function forceRefresh() {
        currencyService.ratesCache = null;
        currencyService.cacheTimestamp = null;
        loadExchangeRates();
        hideApiStats();
    }
    
    function clearCache() {
        localStorage.removeItem('conversionHistory');
        localStorage.removeItem('baseCurrency');
        currencyService.ratesCache = null;
        currencyService.cacheTimestamp = null;
        showNotification('Кэш очищен', 'info', 2000);
        hideApiStats();
    }

    function showNotificationWithExamples() {
        const notification = elements.notification;
        
        notification.innerHTML = `
            <div>
                <p><strong>Неверный формат запроса</strong></p>
                <p>Примеры правильных запросов:</p>
                <ul style="margin: 5px 0; padding-left: 20px;">
                    <li>100 usd to rub</li>
                    <li>50 евро в рублях</li>
                    <li>5000 yen in gbp</li>
                    <li>100$ в евро</li>
                </ul>
            </div>
        `;
        notification.className = 'notification error show';
        
        setTimeout(() => {
            notification.classList.remove('show');
        }, 5000);
    }
    
    window.addEventListener('beforeunload', () => {
        if (appState.updateInterval) {
            clearInterval(appState.updateInterval);
        }
    });
    
    window.loadExchangeRates = loadExchangeRates;
    window.useOfflineData = useOfflineData;
    window.hideApiStats = hideApiStats;
    window.forceRefresh = forceRefresh;
    window.clearCache = clearCache;
    
    initApp();
});