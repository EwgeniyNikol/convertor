class CurrencyService {
    constructor() {
        this.apiEndpoints = [
            {
                name: 'ExchangeRateAPI',
                url: 'https://api.exchangerate-api.com/v4/latest/',
                free: true,
                rateLimit: 1500
            },
            {
                name: 'Frankfurter',
                url: 'https://api.frankfurter.app/latest?base=',
                free: true,
                supports: ['EUR', 'USD', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'SEK', 'NZD']
            },
            {
                name: 'OpenExchangeRates',
                url: 'https://open.er-api.com/v6/latest/',
                free: true,
                requiresKey: false
            }
        ];
        
        this.currentApiIndex = 0;
        this.cacheDuration = 30 * 60 * 1000; 
        this.ratesCache = null;
        this.cacheTimestamp = null;
        this.apiErrors = {};
        
        this.currencyInfo = {
            'USD': { name: 'Доллар США', flag: '🇺🇸', color: '#4CAF50' },
            'EUR': { name: 'Евро', flag: '🇪🇺', color: '#3F51B5' },
            'RUB': { name: 'Российский рубль', flag: '🇷🇺', color: '#FF5722' },
            'GBP': { name: 'Британский фунт', flag: '🇬🇧', color: '#9C27B0' },
            'JPY': { name: 'Японская иена', flag: '🇯🇵', color: '#FF9800' },
            'CNY': { name: 'Китайский юань', flag: '🇨🇳', color: '#F44336' },
            'CHF': { name: 'Швейцарский франк', flag: '🇨🇭', color: '#2196F3' },
            'CAD': { name: 'Канадский доллар', flag: '🇨🇦', color: '#E91E63' },
            'AUD': { name: 'Австралийский доллар', flag: '🇦🇺', color: '#009688' },
            'NZD': { name: 'Новозеландский доллар', flag: '🇳🇿', color: '#8BC34A' },
            'KRW': { name: 'Южнокорейская вона', flag: '🇰🇷', color: '#CDDC39' },
            'INR': { name: 'Индийская рупия', flag: '🇮🇳', color: '#FFC107' },
            'BRL': { name: 'Бразильский реал', flag: '🇧🇷', color: '#795548' },
            'MXN': { name: 'Мексиканское песо', flag: '🇲🇽', color: '#607D8B' },
            'TRY': { name: 'Турецкая лира', flag: '🇹🇷', color: '#673AB7' }
        };
        
        this.apiStats = {
            totalRequests: 0,
            successfulRequests: 0,
            failedRequests: 0,
            lastSuccessfulApi: null
        };
    }
    
    async getExchangeRates(baseCurrency = 'RUB') {
        // Проверяем кэш
        if (this.ratesCache && 
            this.cacheTimestamp && 
            Date.now() - this.cacheTimestamp < this.cacheDuration &&
            this.ratesCache.base === baseCurrency) {
            console.log('Используем кэшированные данные');
            return this.ratesCache;
        }
        
        this.apiStats.totalRequests++;
        
        for (let i = 0; i < this.apiEndpoints.length; i++) {
            const apiIndex = (this.currentApiIndex + i) % this.apiEndpoints.length;
            const api = this.apiEndpoints[apiIndex];
            
            if (api.supports && !api.supports.includes(baseCurrency) && baseCurrency !== 'EUR') {
                console.log(`API ${api.name} не поддерживает ${baseCurrency}, пропускаем`);
                continue;
            }
            
            try {
                console.log(`Пробуем API: ${api.name} для ${baseCurrency}`);
                const data = await this.fetchFromApi(api, baseCurrency);
                
                if (data && data.rates) {
                    this.ratesCache = {
                        base: baseCurrency,
                        rates: data.rates,
                        timestamp: data.timestamp || Math.floor(Date.now() / 1000),
                        source: api.name
                    };
                    this.cacheTimestamp = Date.now();
                    this.currentApiIndex = apiIndex;
                    this.apiStats.successfulRequests++;
                    this.apiStats.lastSuccessfulApi = api.name;
                    
                    console.log(`Успешно получили данные от ${api.name}`);
                    return this.ratesCache;
                }
            } catch (error) {
                console.warn(`API ${api.name} недоступно:`, error.message);
                this.apiErrors[api.name] = error.message;
                this.apiStats.failedRequests++;
                
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }
        
        console.log('Все API недоступны, используем запасные данные');
        return this.getFallbackRates(baseCurrency);
    }
    
    async fetchFromApi(api, baseCurrency) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        
        try {
            let url;
            
            if (api.name === 'Frankfurter' && baseCurrency !== 'EUR') {
                url = `${api.url}EUR`;
            } else {
                url = `${api.url}${baseCurrency}`;
            }
            
            console.log(`Запрашиваем: ${url}`);
            
            const response = await fetch(url, {
                signal: controller.signal,
                headers: {
                    'Accept': 'application/json'
                }
            });
            
            clearTimeout(timeoutId);
            
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const data = await response.json();
            
            if (api.name === 'Frankfurter' && baseCurrency !== 'EUR') {
                return this.convertFromEur(data, baseCurrency);
            }
            
            if (!data.rates || typeof data.rates !== 'object') {
                throw new Error('Неверный формат данных от API');
            }
            
            return {
                rates: data.rates,
                timestamp: data.timestamp || data.time_last_update_unix || Math.floor(Date.now() / 1000),
                base: data.base || baseCurrency
            };
            
        } catch (error) {
            clearTimeout(timeoutId);
            throw error;
        }
    }
    
    convertFromEur(data, targetBase) {
        if (!data.rates || !data.rates[targetBase]) {
            throw new Error(`Не могу конвертировать из EUR в ${targetBase}`);
        }
        
        const eurToTarget = data.rates[targetBase];
        const convertedRates = {};
        
        Object.keys(data.rates).forEach(currency => {
            if (currency === targetBase) {
                convertedRates['EUR'] = 1 / eurToTarget;
            } else {
                convertedRates[currency] = data.rates[currency] / eurToTarget;
            }
        });
        
        return {
            rates: convertedRates,
            timestamp: data.timestamp || Math.floor(Date.now() / 1000),
            base: targetBase
        };
    }
    
    getFallbackRates(baseCurrency) {
        console.log('Используем запасные (оффлайн) данные');
       
        const fallbackRates = {
            'USD': { 
                'EUR': 0.92, 'RUB': 92.50, 'GBP': 0.79, 'JPY': 148.25, 
                'CNY': 7.25, 'CHF': 0.88, 'CAD': 1.36, 'AUD': 1.52,
                'NZD': 1.65, 'KRW': 1325.00, 'INR': 83.10, 'BRL': 4.98,
                'MXN': 17.05, 'TRY': 32.15
            },
            'EUR': { 
                'USD': 1.09, 'RUB': 100.75, 'GBP': 0.86, 'JPY': 161.50, 
                'CNY': 7.88, 'CHF': 0.96, 'CAD': 1.48, 'AUD': 1.65,
                'NZD': 1.79, 'KRW': 1440.00, 'INR': 90.30, 'BRL': 5.41,
                'MXN': 18.52, 'TRY': 34.95
            },
            'RUB': { 
                'USD': 0.0108, 'EUR': 0.0099, 'GBP': 0.0085, 'JPY': 1.60, 
                'CNY': 0.0784, 'CHF': 0.0095, 'CAD': 0.0147, 'AUD': 0.0164,
                'NZD': 0.0178, 'KRW': 14.32, 'INR': 0.90, 'BRL': 0.0538,
                'MXN': 0.184, 'TRY': 0.347
            },
            'GBP': { 
                'USD': 1.27, 'EUR': 1.16, 'RUB': 117.25, 'JPY': 188.50, 
                'CNY': 9.18, 'CHF': 1.11, 'CAD': 1.71, 'AUD': 1.92,
                'NZD': 2.08, 'KRW': 1680.00, 'INR': 105.10, 'BRL': 6.30,
                'MXN': 21.60, 'TRY': 40.65
            },
            'JPY': { 
                'USD': 0.00675, 'EUR': 0.00619, 'RUB': 0.625, 'GBP': 0.0053, 
                'CNY': 0.0489, 'CHF': 0.00594, 'CAD': 0.00918, 'AUD': 0.0103,
                'NZD': 0.0111, 'KRW': 8.94, 'INR': 0.561, 'BRL': 0.0336,
                'MXN': 0.115, 'TRY': 0.217
            }
        };
        
        if (fallbackRates[baseCurrency]) {
            return {
                base: baseCurrency,
                rates: fallbackRates[baseCurrency],
                timestamp: Math.floor(Date.now() / 1000),
                source: 'Fallback Data',
                isFallback: true
            };
        }
        
        const usdRates = fallbackRates['USD'];
        if (usdRates[baseCurrency]) {
            const rateToUsd = 1 / usdRates[baseCurrency];
            const convertedRates = {};
            
            Object.keys(usdRates).forEach(currency => {
                if (currency === baseCurrency) {
                    convertedRates['USD'] = rateToUsd;
                } else {
                    convertedRates[currency] = usdRates[currency] * rateToUsd;
                }
            });
            
            return {
                base: baseCurrency,
                rates: convertedRates,
                timestamp: Math.floor(Date.now() / 1000),
                source: 'Fallback Data (converted)',
                isFallback: true
            };
        }
        
        console.warn(`Неизвестная валюта для фолбэка: ${baseCurrency}`);
        return {
            base: baseCurrency,
            rates: {},
            timestamp: Math.floor(Date.now() / 1000),
            source: 'Empty Fallback',
            isFallback: true
        };
    }
    
    async convertCurrency(amount, fromCurrency, toCurrency) {
        try {
            console.log(`Конвертация: ${amount} ${fromCurrency} → ${toCurrency}`);
            
            if (fromCurrency === toCurrency) {
                return {
                    amount: amount,
                    from: fromCurrency,
                    to: toCurrency,
                    rate: 1,
                    result: amount,
                    timestamp: Math.floor(Date.now() / 1000),
                    source: 'Same currency'
                };
            }
            
            const data = await this.getExchangeRates(fromCurrency);
            
            if (!data.rates || !data.rates[toCurrency]) {
                return await this.convertViaUSD(amount, fromCurrency, toCurrency);
            }
            
            const rate = data.rates[toCurrency];
            const result = amount * rate;
            
            return {
                amount: amount,
                from: fromCurrency,
                to: toCurrency,
                rate: rate,
                result: parseFloat(result.toFixed(2)),
                timestamp: data.timestamp,
                source: data.source,
                isFallback: data.isFallback || false
            };
        } catch (error) {
            console.error('Ошибка при конвертации:', error);
            return this.convertWithFallback(amount, fromCurrency, toCurrency, error);
        }
    }
    
    async convertViaUSD(amount, fromCurrency, toCurrency) {
        console.log(`Прямого курса нет, конвертируем через USD`);
        
        const toUsd = await this.getExchangeRates('USD');
        const fromUsd = await this.getExchangeRates(fromCurrency);
        
        if (!toUsd.rates[fromCurrency] || !fromUsd.rates[toCurrency]) {
            throw new Error(`Не могу конвертировать ${fromCurrency} → ${toCurrency} даже через USD`);
        }
        
        const usdAmount = amount / toUsd.rates[fromCurrency];
        const result = usdAmount * fromUsd.rates[toCurrency];
        
        return {
            amount: amount,
            from: fromCurrency,
            to: toCurrency,
            rate: result / amount,
            result: parseFloat(result.toFixed(2)),
            timestamp: Math.floor(Date.now() / 1000),
            source: 'Via USD',
            isFallback: true
        };
    }
    
    convertWithFallback(amount, fromCurrency, toCurrency, originalError) {
        console.log('Используем запасной метод конвертации');
        
        const fallbackData = this.getFallbackRates(fromCurrency);
        
        if (fallbackData.rates && fallbackData.rates[toCurrency]) {
            const rate = fallbackData.rates[toCurrency];
            const result = amount * rate;
            
            return {
                amount: amount,
                from: fromCurrency,
                to: toCurrency,
                rate: rate,
                result: parseFloat(result.toFixed(2)),
                timestamp: fallbackData.timestamp,
                source: 'Fallback Conversion',
                isFallback: true,
                originalError: originalError?.message
            };
        }
        
        throw new Error(`Не удалось конвертировать ${fromCurrency} → ${toCurrency}`);
    }
        
    parseQuery(query) {
        if (!query || typeof query !== 'string') {
            return null;
        }
        
        console.log('Парсим запрос:', query);
        
        const lowerQuery = query.toLowerCase().trim();
        
        const currencyMap = {
            'usd': 'USD', 'дол': 'USD', 'доллар': 'USD', 'долларов': 'USD', 'доллары': 'USD',
            '$': 'USD',
            
            'eur': 'EUR', 'евр': 'EUR', 'евро': 'EUR', '€': 'EUR',
            
            'rub': 'RUB', 'руб': 'RUB', 'рубль': 'RUB', 'рублей': 'RUB', 'рубли': 'RUB',
            '₽': 'RUB',
            
            'gbp': 'GBP', 'фун': 'GBP', 'фунт': 'GBP', 'фунтов': 'GBP', 'фунты': 'GBP',
            '£': 'GBP',
            
            'jpy': 'JPY', 'йен': 'JPY', 'иен': 'JPY', 'йена': 'JPY', 'иена': 'JPY', 
            'йеной': 'JPY', 'иеной': 'JPY', 'йене': 'JPY', 'иене': 'JPY', '¥': 'JPY',
            
            'cny': 'CNY', 'юан': 'CNY', 'юань': 'CNY', 'юаней': 'CNY', 'юани': 'CNY',
            
            'chf': 'CHF', 'фран': 'CHF', 'франк': 'CHF', 'франков': 'CHF',
            
            'cad': 'CAD', 'канад': 'CAD',
            'aud': 'AUD', 'австрал': 'AUD',
            'nzd': 'NZD', 'новозеланд': 'NZD',
            'krw': 'KRW', 'вон': 'KRW', 'вона': 'KRW',
            'inr': 'INR', 'рупи': 'INR',
            'brl': 'BRL', 'реал': 'BRL',
            'mxn': 'MXN', 'песо': 'MXN',
            'try': 'TRY', 'лира': 'TRY'
        };
        
        const prepositions = ['в', 'to', 'in', 'к', 'из', 'from'];
        
        let normalized = lowerQuery;
        prepositions.forEach(prep => {
            const regex = new RegExp(`\\s${prep}\\s`, 'g');
            normalized = normalized.replace(regex, ' to ');
        });
        
        normalized = normalized.replace(/\s+(?:в|to|in|к|из|from)$/g, '');
        normalized = normalized.replace(/^(?:в|to|in|к|из|from)\s+/g, '');
        
        console.log('Нормализованный запрос:', normalized);
        
        const numberMatch = normalized.match(/^([\d\s,\.]+)/);
        if (!numberMatch) {
            console.log('Не найдено число в запросе');
            return null;
        }
        const amountStr = numberMatch[1].trim().replace(/\s/g, '').replace(',', '.');
        const amount = parseFloat(amountStr);
        
        if (isNaN(amount) || amount <= 0) {
            console.log('Некорректная сумма:', amountStr);
            return null;
        }
        
        const restOfQuery = normalized.substring(numberMatch[0].length).trim();
        console.log('Остаток запроса:', restOfQuery);
        
        const parts = restOfQuery.split(/\s+/);
        
        if (parts.length < 2) {
            console.log('Недостаточно частей в запросе');
            return null;
        }
        
        let fromCurrency = null;
        let toCurrency = null;
        
        for (let i = 0; i < parts.length; i++) {
            const part = parts[i];
            
            if (!fromCurrency) {
                const currentCheck = this.findCurrencyInText(part, currencyMap);
                const nextCheck = i + 1 < parts.length ? 
                    this.findCurrencyInText(part + ' ' + parts[i + 1], currencyMap) : null;
                
                if (nextCheck) {
                    fromCurrency = nextCheck;
                    i++; 
                } else if (currentCheck) {
                    fromCurrency = currentCheck;
                }
            } 
            else if (!toCurrency && part !== 'to') {
                const currentCheck = this.findCurrencyInText(part, currencyMap);
                const nextCheck = i + 1 < parts.length ? 
                    this.findCurrencyInText(part + ' ' + parts[i + 1], currencyMap) : null;
                
                if (nextCheck) {
                    toCurrency = nextCheck;
                    i++; 
                } else if (currentCheck) {
                    toCurrency = currentCheck;
                }
            }
        }
        
        if (!fromCurrency || !toCurrency) {
            const allMatches = this.findAllCurrenciesInText(restOfQuery, currencyMap);
            if (allMatches.length >= 2) {
                fromCurrency = fromCurrency || allMatches[0];
                toCurrency = toCurrency || allMatches[1];
            } else if (allMatches.length === 1) {
                fromCurrency = fromCurrency || allMatches[0];
                if (restOfQuery.includes('рубл') || restOfQuery.includes('rub')) {
                    toCurrency = 'RUB';
                } else if (restOfQuery.includes('доллар') || restOfQuery.includes('usd') || restOfQuery.includes('$')) {
                    toCurrency = 'USD';
                } else if (restOfQuery.includes('евро') || restOfQuery.includes('eur') || restOfQuery.includes('€')) {
                    toCurrency = 'EUR';
                }
            }
        }
        
        if (!fromCurrency || !toCurrency) {
            console.log('Не удалось определить валюты. From:', fromCurrency, 'To:', toCurrency);
            return null;
        }
        
        console.log('Результат парсинга:', { amount, fromCurrency, toCurrency });
        
        return { amount, fromCurrency, toCurrency };
    }

    findCurrencyInText(text, currencyMap) {
        if (currencyMap[text]) {
            return currencyMap[text];
        }
        
        for (const [key, value] of Object.entries(currencyMap)) {
            if (text.includes(key)) {
                return value;
            }
        }
        
        const codeMatch = text.match(/\b([A-Z]{3})\b/);
        if (codeMatch) {
            return codeMatch[1];
        }
        
        return null;
    }

    findAllCurrenciesInText(text, currencyMap) {
        const found = [];
        
        const codeMatches = text.match(/\b([A-Z]{3})\b/g);
        if (codeMatches) {
            codeMatches.forEach(code => {
                if (!found.includes(code)) {
                    found.push(code);
                }
            });
        }
        
        for (const [key, value] of Object.entries(currencyMap)) {
            if (text.includes(key) && !found.includes(value)) {
                found.push(value);
            }
        }
        
        return found;
    }

    normalizeCurrencyCode(currencyStr) {
        const currencyMap = {
            'usd': 'USD', 'дол': 'USD', 'доллар': 'USD',
            'eur': 'EUR', 'евр': 'EUR', 'евро': 'EUR',
            'rub': 'RUB', 'руб': 'RUB', 'рубль': 'RUB',
            'gbp': 'GBP', 'фун': 'GBP', 'фунт': 'GBP',
            'jpy': 'JPY', 'йен': 'JPY', 'иен': 'JPY',
            'cny': 'CNY', 'юан': 'CNY', 'юань': 'CNY',
            'chf': 'CHF', 'фран': 'CHF', 'франк': 'CHF'
        };
        
        const lowerStr = currencyStr.toLowerCase();
        
        if (currencyMap[lowerStr]) {
            return currencyMap[lowerStr];
        }
        
        for (const [key, value] of Object.entries(currencyMap)) {
            if (lowerStr.includes(key)) {
                return value;
            }
        }
        
        if (currencyStr.length === 3) {
            return currencyStr.toUpperCase();
        }
        
        return null;
    }
    
    getCurrencyInfo(currencyCode) {
        return this.currencyInfo[currencyCode] || { 
            name: currencyCode, 
            flag: '💱', 
            color: '#9E9E9E' 
        };
    }
    
    formatCurrency(amount, currencyCode) {
        if (amount < 0.01 && amount > 0) {
            return new Intl.NumberFormat('ru-RU', {
                minimumFractionDigits: 4,
                maximumFractionDigits: 6
            }).format(amount);
        }
        
        if (amount < 1 && amount >= 0.01) {
            return new Intl.NumberFormat('ru-RU', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 4
            }).format(amount);
        }
        
        return new Intl.NumberFormat('ru-RU', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(amount);
    }
    
    formatTimestamp(timestamp) {
        if (!timestamp) return 'неизвестно';
        
        const date = new Date(timestamp * 1000);
        return date.toLocaleTimeString('ru-RU', { 
            hour: '2-digit', 
            minute: '2-digit'
        });
    }
    
    async checkApiHealth() {
        const results = {};
        
        for (const api of this.apiEndpoints) {
            try {
                const startTime = Date.now();
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 5000);
                
                const response = await fetch(`${api.url}USD`, { 
                    method: 'GET',
                    signal: controller.signal
                });
                
                clearTimeout(timeoutId);
                const responseTime = Date.now() - startTime;
                
                results[api.name] = {
                    status: response.ok ? 'healthy' : 'unhealthy',
                    responseTime: responseTime,
                    statusCode: response.status
                };
            } catch (error) {
                results[api.name] = {
                    status: 'offline',
                    error: error.message
                };
            }
        }
        
        return results;
    }
    
    getStats() {
        return {
            ...this.apiStats,
            cacheAge: this.cacheTimestamp ? Date.now() - this.cacheTimestamp : null,
            currentApi: this.apiEndpoints[this.currentApiIndex]?.name,
            apiErrors: this.apiErrors
        };
    }
}