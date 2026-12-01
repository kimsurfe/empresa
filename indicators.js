// indicators.js - Dashboard de Indicadores Comerciais (Power BI Style)
// Sistema KR Gestão de Marcas

(function() {
    'use strict';

    let billingMasterData = [];
    let billingFilteredData = [];
    let activeBrand = 'NEW ERA';
    let availableYears = [];
    let rankingDisplayLimit = 10;
    let currentDatasetType = localStorage.getItem('empresa_indicators_dataset_type') || 'extrato';
    const CURRENT_BILLING_VERSION = '20261109_extrato_ped_v11';
    let currentKpiDisplayMode = localStorage.getItem('empresa_indicators_kpi_mode') || 'both';
    if (!['both', 'values', 'pieces'].includes(currentKpiDisplayMode)) {
        currentKpiDisplayMode = 'both';
    }

    let isIndicatorsModuleInitialized = false;

    // Controle de Visibilidade (Olhinho igual senha) dos Cards de KPI
    let hiddenKpiCards = new Set();
    try {
        const rawHidden = localStorage.getItem('empresa_hidden_kpi_cards');
        if (rawHidden) {
            const parsedHidden = JSON.parse(rawHidden);
            if (Array.isArray(parsedHidden)) hiddenKpiCards = new Set(parsedHidden);
        }
    } catch (e) {}

    function saveHiddenKpiCards() {
        try {
            localStorage.setItem('empresa_hidden_kpi_cards', JSON.stringify(Array.from(hiddenKpiCards)));
        } catch (e) {}
    }

    function syncMasterKpiEyeButton() {
        const allCards = Array.from(document.querySelectorAll('.indicators-kpis-grid .kpi-card, #comp-product-kpis-grid .kpi-card'))
            .filter(c => c.style.display !== 'none');
        const allMasked = allCards.length > 0 && allCards.every(c => c.classList.contains('kpi-masked'));
        const iconEl = document.getElementById('icon-toggle-all-kpis-eye');
        const labelEl = document.getElementById('label-toggle-all-kpis-eye');
        if (iconEl) iconEl.className = allMasked ? 'bx bx-hide' : 'bx bx-show';
        if (labelEl) labelEl.textContent = allMasked ? 'Mostrar Valores' : 'Ocultar Valores';
    }

    function ensureKpiEyeButtons() {
        const allCards = document.querySelectorAll('.indicators-kpis-grid .kpi-card, #comp-product-kpis-grid .kpi-card');
        allCards.forEach((card, idx) => {
            if (!card.dataset.kpiKey) {
                card.dataset.kpiKey = card.id || `comp-prod-kpi-${idx}`;
            }
            const key = card.dataset.kpiKey;
            const header = card.querySelector('.kpi-header');
            if (header && !header.querySelector('.kpi-eye-btn')) {
                const eyeBtn = document.createElement('button');
                eyeBtn.type = 'button';
                eyeBtn.className = 'kpi-eye-btn';
                eyeBtn.title = 'Mostrar / ocultar valores deste KPI';
                eyeBtn.setAttribute('onclick', 'window.toggleKpiCardEye(this, event)');
                eyeBtn.innerHTML = `<i class='bx bx-show'></i>`;

                const existingBadge = header.querySelector('.kpi-icon-badge, .badge');
                if (existingBadge) {
                    const wrapper = document.createElement('div');
                    wrapper.className = 'kpi-header-actions';
                    header.insertBefore(wrapper, existingBadge);
                    wrapper.appendChild(eyeBtn);
                    wrapper.appendChild(existingBadge);
                } else {
                    header.appendChild(eyeBtn);
                }
            }
            const isMasked = hiddenKpiCards.has(key);
            card.classList.toggle('kpi-masked', isMasked);
            const btnIcon = card.querySelector('.kpi-eye-btn i');
            if (btnIcon) {
                btnIcon.className = isMasked ? 'bx bx-hide' : 'bx bx-show';
            }
        });
        syncMasterKpiEyeButton();
    }

    window.toggleKpiCardEye = function(btn, event) {
        if (event) event.stopPropagation();
        const card = btn.closest('.kpi-card');
        if (!card) return;
        const key = card.dataset.kpiKey || card.id;
        if (!key) return;
        if (hiddenKpiCards.has(key)) {
            hiddenKpiCards.delete(key);
        } else {
            hiddenKpiCards.add(key);
        }
        saveHiddenKpiCards();
        ensureKpiEyeButtons();
    };

    window.toggleAllKpisVisibility = function() {
        ensureKpiEyeButtons();
        const visibleCards = Array.from(document.querySelectorAll('.indicators-kpis-grid .kpi-card, #comp-product-kpis-grid .kpi-card'))
            .filter(c => c.style.display !== 'none');
        const allMasked = visibleCards.length > 0 && visibleCards.every(c => c.classList.contains('kpi-masked'));
        visibleCards.forEach(c => {
            const key = c.dataset.kpiKey || c.id;
            if (!key) return;
            if (allMasked) {
                hiddenKpiCards.delete(key);
            } else {
                hiddenKpiCards.add(key);
            }
        });
        saveHiddenKpiCards();
        ensureKpiEyeButtons();
    };

    // Variáveis e instâncias do Confronto (A Entregar X Faturamento)
    let chartCompMonthlyInstance = null;
    let chartCompDailyInstance = null;
    let chartCompClassesInstance = null;
    let currentCompSubTab = 'cnpj';
    let currentCompSort = 'total_desc';
    let currentCompSearch = '';
    let compChartDisplayMode = 'values';
    let currentCompCnpjList = [];
    let currentCompMonthList = [];
    let currentCompDateList = [];
    let compExpandedCnpjs = new Set();
    let lastCompFilteredBilling = [];
    let lastCompFilteredExtrato = [];
    let currentCompProductList = [];
    let currentCompProductSearch = '';
    let currentCompProductSort = 'total_desc';

    // --------------------------------------------------------------------------
    // ESTADO E PLUGINS DE DATALABELS / VALORES COMPACTOS NOS GRÁFICOS
    // --------------------------------------------------------------------------
    let showCompMonthlyValues = false;
    window.toggleCompMonthlyValues = function() {
        showCompMonthlyValues = !showCompMonthlyValues;
        const btn = document.getElementById('btn-toggle-comp-monthly-val');
        const icon = document.getElementById('icon-toggle-comp-monthly-val');
        const label = document.getElementById('label-toggle-comp-monthly-val');
        if (btn) btn.classList.toggle('active', showCompMonthlyValues);
        if (icon) icon.className = showCompMonthlyValues ? 'bx bx-hide' : 'bx bx-show';
        if (label) label.textContent = showCompMonthlyValues ? 'Ocultar Valores' : 'Mostrar Valores';
        if (chartCompMonthlyInstance) chartCompMonthlyInstance.update();
    };

    let showDailyChartValues = false;
    window.toggleDailyChartValues = function() {
        showDailyChartValues = !showDailyChartValues;
        const btn = document.getElementById('btn-toggle-daily-val');
        const icon = document.getElementById('icon-toggle-daily-val');
        const label = document.getElementById('label-toggle-daily-val');
        if (btn) btn.classList.toggle('active', showDailyChartValues);
        if (icon) icon.className = showDailyChartValues ? 'bx bx-hide' : 'bx bx-show';
        if (label) label.textContent = showDailyChartValues ? 'Ocultar Valores' : 'Mostrar Valores';
        if (chartDailyInstance) chartDailyInstance.update();
    };

    window.billingMasterNfIndex = new Map();
    function initBillingMasterNfIndex() {
        if (window.billingMasterNfIndex && window.billingMasterNfIndex.size > 0) return;
        const master = window.INITIAL_BILLING_NEW_ERA;
        if (!Array.isArray(master)) return;
        master.forEach(it => {
            const nf = (it.nf || '').toString().trim();
            if (nf && /\d/.test(nf) && !/programad/i.test(nf)) {
                const cleanC = cleanDigits(it.c);
                const cli = (it.cli || '').toString().trim();
                const fant = (it.f || '').toString().trim().toUpperCase();
                const d = (it.d || '').toString().trim();
                const p = (it.p || '').toString().trim();
                const cor = (it.cor || '').toString().trim();

                if (d) {
                    if (cleanC) {
                        window.billingMasterNfIndex.set(cleanC + '_' + d, nf);
                        if (p) window.billingMasterNfIndex.set(cleanC + '_' + d + '_' + p + '_' + cor, nf);
                    }
                    if (cli) {
                        window.billingMasterNfIndex.set('CLI_' + cli + '_' + d, nf);
                        if (p) window.billingMasterNfIndex.set('CLI_' + cli + '_' + d + '_' + p + '_' + cor, nf);
                    }
                    if (fant) {
                        window.billingMasterNfIndex.set('FANT_' + fant + '_' + d, nf);
                        if (p) window.billingMasterNfIndex.set('FANT_' + fant + '_' + d + '_' + p + '_' + cor, nf);
                    }
                }
            }
        });
    }

        function isCleanValidNf(nfStr) {
        if (!nfStr) return false;
        const str = nfStr.toString().trim();
        if (!str || str === '-' || /programad/i.test(str)) return false;
        return /\d/.test(str);
    }

    // Helper para cruzar Nota Fiscal com Pedido Interno e Pedido Externo da NEW ERA
    function getPedidoInfoForNf(nfNum) {
        if (!nfNum) return null;
        const clean = nfNum.toString().trim();
        if (!clean) return null;
        const map = window.NEW_ERA_NF_TO_PED;
        if (!map) return null;

        // Correspondência direta (ex: "0332964")
        if (map[clean]) return { ped: map[clean][0] || '', pedExt: map[clean][1] || '' };

        // Correspondência sem zeros à esquerda (ex: "332964")
        const unpadded = clean.replace(/^0+/, '');
        if (unpadded && map[unpadded]) return { ped: map[unpadded][0] || '', pedExt: map[unpadded][1] || '' };

        // Correspondência com 7 dígitos padded (padrão NEW ERA)
        const padded7 = unpadded ? unpadded.padStart(7, '0') : '';
        if (padded7 && map[padded7]) return { ped: map[padded7][0] || '', pedExt: map[padded7][1] || '' };

        return null;
    }

    // Helper para obter Pedido Externo a partir do Pedido Interno
    function getPedidoExtForPed(pedNum) {
        if (!pedNum) return '';
        const clean = pedNum.toString().trim();
        if (!clean) return '';
        const extMap = window.NEW_ERA_PED_EXT_MAP;
        if (extMap && extMap[clean]) return extMap[clean];
        const unpadded = clean.replace(/^0+/, '');
        if (extMap && extMap[unpadded]) return extMap[unpadded];
        return '';
    }

    function getCleanNfNumber(item) {
        if (!item) return '';
        let val = (item.nf || item.nota || item.notafiscal || item.numNf || '').toString().trim();
        if (!isCleanValidNf(val)) {
            const altDoc = (item.doc || item.numero || item.num || '').toString().trim();
            if (altDoc && /\d/.test(altDoc) && !/programad/i.test(altDoc)) {
                return altDoc;
            }
            initBillingMasterNfIndex();
            if (window.billingMasterNfIndex && window.billingMasterNfIndex.size > 0) {
                const cleanC = cleanDigits(item.c);
                const cli = (item.cli || '').toString().trim();
                const fant = (item.f || '').toString().trim().toUpperCase();
                const d = (item.d || '').toString().trim();
                const p = (item.p || '').toString().trim();
                const cor = (item.cor || '').toString().trim();

                const candidateKeys = [];
                if (cleanC && d && p) candidateKeys.push(cleanC + '_' + d + '_' + p + '_' + cor);
                if (cli && d && p) candidateKeys.push('CLI_' + cli + '_' + d + '_' + p + '_' + cor);
                if (fant && d && p) candidateKeys.push('FANT_' + fant + '_' + d + '_' + p + '_' + cor);
                if (cleanC && d) candidateKeys.push(cleanC + '_' + d);
                if (cli && d) candidateKeys.push('CLI_' + cli + '_' + d);
                if (fant && d) candidateKeys.push('FANT_' + fant + '_' + d);

                for (let i = 0; i < candidateKeys.length; i++) {
                    const k = candidateKeys[i];
                    if (window.billingMasterNfIndex.has(k)) {
                        return window.billingMasterNfIndex.get(k);
                    }
                }
            }
            return '';
        }
        return val;
    }

    function formatBRLNoCents(val) {
        return 'R$ ' + Math.round(val || 0).toLocaleString('pt-BR');
    }

    function formatCompactChartValue(val, isPieces) {
        if (!val || val <= 0) return '';
        if (isPieces) {
            return val >= 1000 ? (val / 1000).toFixed(val % 1000 === 0 ? 0 : 1) + 'k' : '' + Math.round(val);
        } else {
            if (val >= 1000000) {
                return 'R$ ' + (val / 1000000).toFixed(val % 1000000 === 0 ? 0 : 1) + 'M';
            } else if (val >= 1000) {
                return 'R$ ' + Math.round(val / 1000) + 'k';
            } else {
                return 'R$ ' + Math.round(val);
            }
        }
    }
    let compProductSortCol = 'totalV';
    let compProductSortDir = 'desc';
    let compRankingDisplayLimit = 10;
    let compProductGroupMode = localStorage.getItem('empresa_comp_product_group_mode') || 'sku';
    let stdProductGroupMode = localStorage.getItem('empresa_std_product_group_mode') || 'sku';
    let compMasterSummaryExpanded = true; // Exibe todas as linhas de CNPJ por padrão

    window.toggleCompMasterSummary = function() {
        compMasterSummaryExpanded = !compMasterSummaryExpanded;
        const label = document.getElementById('label-comp-cnpj-expand-all');
        if (label) {
            label.textContent = compMasterSummaryExpanded ? 'Recolher Resumo' : 'Expandir Clientes';
        }
        const cardToggleIcon = document.getElementById('icon-toggle-comp-card');
        const cardToggleLabel = document.getElementById('label-toggle-comp-card');
        if (cardToggleIcon) cardToggleIcon.className = compMasterSummaryExpanded ? 'bx bx-chevron-up' : 'bx bx-chevron-down';
        if (cardToggleLabel) cardToggleLabel.textContent = compMasterSummaryExpanded ? 'Recolher' : 'Expandir';

        const controlsBar = document.getElementById('comp-controls-bar');
        if (controlsBar) controlsBar.style.display = (currentCompSubTab === 'cnpj' && compMasterSummaryExpanded) ? 'flex' : 'none';
        const dateToolbar = document.querySelector('.comp-date-toolbar');
        if (dateToolbar) dateToolbar.style.display = (currentCompSubTab === 'date' && compMasterSummaryExpanded) ? 'flex' : 'none';
        const prodToolbar = document.querySelector('.comp-product-toolbar');
        if (prodToolbar) prodToolbar.style.display = (currentCompSubTab === 'product' && compMasterSummaryExpanded) ? 'flex' : 'none';

        renderCompCnpjTable();
        renderCompMonthTable();
        renderCompDateTable();
        renderCompProductTable();
    };
    let compCnpjGroupByGroup = false; // Sempre exibir por CNPJ (sem agrupar por rede)
    let compExpandedGroups = new Set();

    window.setCompProductGroupMode = function(mode) {
        if (!['ref', 'sku'].includes(mode)) mode = 'sku';
        compProductGroupMode = mode;
        try { localStorage.setItem('empresa_comp_product_group_mode', mode); } catch(e) {}

        document.querySelectorAll('#comp-product-mode-toggle-toolbar .btn-product-mode-pill, #comp-product-mode-toggle-header .btn-product-mode-pill').forEach(btn => {
            const isTarget = (btn.getAttribute('onclick') && btn.getAttribute('onclick').indexOf("'" + mode + "'") !== -1) || btn.id.indexOf(mode) !== -1;
            btn.classList.toggle('active', isTarget);
        });

        buildCompProductList(lastCompFilteredBilling, lastCompFilteredExtrato);
    };

    window.setStdProductGroupMode = function(mode) {
        if (!['ref', 'sku'].includes(mode)) mode = 'sku';
        stdProductGroupMode = mode;
        try { localStorage.setItem('empresa_std_product_group_mode', mode); } catch(e) {}

        document.querySelectorAll('#std-product-mode-toggle .btn-product-mode-pill').forEach(btn => {
            const isTarget = (btn.getAttribute('onclick') && btn.getAttribute('onclick').indexOf("'" + mode + "'") !== -1) || btn.id.indexOf(mode) !== -1;
            btn.classList.toggle('active', isTarget);
        });

        if (billingFilteredData && billingFilteredData.length > 0) {
            let totRev = 0, totPcs = 0;
            billingFilteredData.forEach(it => { totRev += (it.v || 0); totPcs += (it.q || 0); });
            renderTopProducts(billingFilteredData, totRev, totPcs);
        }
    };

    let compCardSectionExpanded = true;
    window.toggleComparisonCardSection = function() {
        const body = document.getElementById('comp-tables-collapsible-body');
        compCardSectionExpanded = !compCardSectionExpanded;
        const icon = document.getElementById('icon-toggle-comp-card');
        const label = document.getElementById('label-toggle-comp-card');
        if (body) body.style.display = compCardSectionExpanded ? 'block' : 'none';
        if (icon) icon.className = compCardSectionExpanded ? 'bx bx-chevron-up' : 'bx bx-chevron-down';
        if (label) label.textContent = compCardSectionExpanded ? 'Recolher' : 'Expandir';

    };











    window.toggleCompCnpjGrouping = function() {
        compCnpjGroupByGroup = !compCnpjGroupByGroup;
        try { localStorage.setItem('empresa_comp_cnpj_group', compCnpjGroupByGroup); } catch(e) {}
        const btn = document.getElementById('btn-comp-cnpj-group-toggle');
        if (btn) {
            btn.classList.toggle('active', compCnpjGroupByGroup);
            btn.innerHTML = `<i class='bx ${compCnpjGroupByGroup ? 'bx-folder' : 'bx-list-ul'}'></i> ${compCnpjGroupByGroup ? 'Agrupado por Grupo' : 'Todas as Lojas'}`;
        }
        const btnExp = document.getElementById('btn-comp-cnpj-expand-all');
        if (btnExp) {
            btnExp.style.display = compCnpjGroupByGroup ? 'inline-flex' : 'none';
        }
        renderCompCnpjTable();
    };

    window.toggleCompGroup = function(groupName) {
        if (compExpandedGroups.has(groupName)) {
            compExpandedGroups.delete(groupName);
        } else {
            compExpandedGroups.add(groupName);
        }
        renderCompCnpjTable();
    };

    window.toggleAllCompCnpjGroups = function() {
        const allGroups = new Set();
        currentCompCnpjList.forEach(r => {
            const gName = (r.rede || r.grupo || r.fantasia || 'Sem Grupo').trim() || 'Sem Grupo';
            allGroups.add(gName);
        });

        if (compExpandedGroups.size === allGroups.size) {
            compExpandedGroups.clear();
        } else {
            allGroups.forEach(g => compExpandedGroups.add(g));
        }

        const label = document.getElementById('label-comp-cnpj-expand-all');
        const icon = document.getElementById('icon-comp-cnpj-expand-all');
        const isAllCollapsed = (allGroups.size > 0 && compExpandedGroups.size === allGroups.size);
        if (label) label.textContent = isAllCollapsed ? 'Recolher Todos' : 'Expandir Todos';
        if (icon) icon.className = isAllCollapsed ? 'bx bx-collapse-vertical' : 'bx bx-expand-vertical';

        renderCompCnpjTable();
    };

    // Estado de Ordenão e Agrupamento das Tabelas de Confronto
    let compDateSortCol = 'date';
    let compDateSortDir = 'asc'; // 'asc' (crescente do mês/data) ou 'desc'
    let compDateGroupByMonth = true; // Por padrão agrupa pelo mês
    let compDateCollapsedMonths = new Set();
    let compMonthSortCol = 'key';
    let compMonthSortDir = 'asc'; // 'asc' (crescente do mês)
    let compCnpjSortCol = 'totalV';
    let compCnpjSortDir = 'desc';

    // --------------------------------------------------------------------------
    // ARMAZEnão ROBUSTO INDEXEDDB (Bypassa o limite de 5MB do localStorage)
    // --------------------------------------------------------------------------
    const IDB_NAME = 'EmpresaIndicatorsDB';
    const IDB_VERSION = 1;
    const IDB_STORE = 'datasets';

    let memoryBillingCustom = null;
    let memoryExtratoCustom = null;

    function openIndicatorsIDB() {
        return new Promise((resolve, reject) => {
            if (!window.indexedDB) {
                return reject(new Error('IndexedDB não suportado'));
            }
            const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
            req.onupgradeneeded = function(e) {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(IDB_STORE)) {
                    db.createObjectStore(IDB_STORE);
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async function idbGetDataset(key) {
        try {
            const db = await openIndicatorsIDB();
            return new Promise((resolve) => {
                const tx = db.transaction(IDB_STORE, 'readonly');
                const store = tx.objectStore(IDB_STORE);
                const req = store.get(key);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => resolve(null);
            });
        } catch (e) {
            return null;
        }
    }

    async function idbSetDataset(key, value) {
        try {
            const db = await openIndicatorsIDB();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_STORE, 'readwrite');
                const store = tx.objectStore(IDB_STORE);
                const req = store.put(value, key);
                req.onsuccess = () => resolve(true);
                req.onerror = () => reject(req.error);
            });
        } catch (e) {
            console.warn('Erro ao salvar no IndexedDB:', e);
            return false;
        }
    }

    async function idbRemoveDataset(key) {
        try {
            const db = await openIndicatorsIDB();
            return new Promise((resolve) => {
                const tx = db.transaction(IDB_STORE, 'readwrite');
                const store = tx.objectStore(IDB_STORE);
                const req = store.delete(key);
                req.onsuccess = () => resolve(true);
                req.onerror = () => resolve(false);
            });
        } catch (e) {
            return false;
        }
    }

    // --------------------------------------------------------------------------
    // SINCRONIZAÇÃO EM NUVEM FATIADA (FIRESTORE CHUNKS - SUPORTA PLANILHAS GRANDES)
    // --------------------------------------------------------------------------
    const FIRESTORE_CHUNK_CHAR_LIMIT = 400000;
    const inFlightCloudDownloads = {};
    let isFirestoreIndicatorsSyncBound = false;

    function getCloudDatasetKeys(isExtrato) {
        return {
            docId: isExtrato ? 'extrato_new_era' : 'billing_new_era',
            idbKey: isExtrato ? 'empresa_extrato_new_era_custom' : 'empresa_billing_new_era_custom',
            lsDataKey: isExtrato ? 'empresa_extrato_new_era_custom' : 'empresa_billing_new_era_custom',
            lsDateKey: isExtrato ? 'empresa_extrato_last_updated' : 'empresa_billing_last_updated',
            lsSyncKey: isExtrato ? 'empresa_extrato_cloud_sync_id' : 'empresa_billing_cloud_sync_id',
            typeName: isExtrato ? 'extrato' : 'billing'
        };
    }

    async function uploadDatasetToFirestoreChunked(isExtrato, parsedList, formattedFileDate) {
        if (!window.db || !Array.isArray(parsedList) || parsedList.length === 0) {
            return { ok: false, reason: 'Firebase indisponível ou lista vazia' };
        }
        const keys = getCloudDatasetKeys(isExtrato);
        const metaRef = window.db.collection('settings').doc(`${keys.docId}_meta`);
        const jsonStr = JSON.stringify(parsedList);
        const totalChunks = Math.max(1, Math.ceil(jsonStr.length / FIRESTORE_CHUNK_CHAR_LIMIT));
        const syncId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        let prevChunkCount = 0;
        try {
            const existingMeta = await metaRef.get();
            if (existingMeta.exists && existingMeta.data().chunkCount) {
                prevChunkCount = Number(existingMeta.data().chunkCount) || 0;
            }
        } catch (e) {}

        // 1. Grava todos os blocos antes de atualizar o documento _meta (atualização atômica para leitores)
        const batchSize = 5;
        for (let start = 0; start < totalChunks; start += batchSize) {
            const end = Math.min(start + batchSize, totalChunks);
            const promises = [];
            for (let i = start; i < end; i++) {
                const slice = jsonStr.slice(i * FIRESTORE_CHUNK_CHAR_LIMIT, (i + 1) * FIRESTORE_CHUNK_CHAR_LIMIT);
                const chunkRef = window.db.collection('settings').doc(`${keys.docId}_chunk_${i}`);
                promises.push(chunkRef.set({
                    syncId: syncId,
                    index: i,
                    payload: slice
                }));
            }
            await Promise.all(promises);
        }

        // 2. Marca localmente o syncId antes de publicar o _meta para evitar re-download no próprio navegador
        try { localStorage.setItem(keys.lsSyncKey, syncId); } catch (e) {}

        // 3. Publica o metadado oficial com formato fatiado
        await metaRef.set({
            version: CURRENT_BILLING_VERSION,
            syncId: syncId,
            lastUpdated: formattedFileDate,
            totalRows: parsedList.length,
            chunkCount: totalChunks,
            format: 'json_chunks_v1',
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedBy: localStorage.getItem('empresa_auth_user') || 'Usuário'
        });

        // 4. Remove blocos antigos excedentes em segundo plano, se o novo arquivo for menor
        if (prevChunkCount > totalChunks) {
            for (let i = totalChunks; i < prevChunkCount; i++) {
                window.db.collection('settings').doc(`${keys.docId}_chunk_${i}`).delete().catch(() => {});
            }
        }

        return { ok: true, syncId, totalChunks };
    }

    async function downloadDatasetFromFirestoreChunked(isExtrato, meta) {
        if (!window.db || !meta || meta.format !== 'json_chunks_v1' || !meta.syncId || !meta.chunkCount) {
            return;
        }
        const keys = getCloudDatasetKeys(isExtrato);
        const localSyncId = localStorage.getItem(keys.lsSyncKey);
        const hasMemoryData = isExtrato
            ? (memoryExtratoCustom && memoryExtratoCustom.length > 0)
            : (memoryBillingCustom && memoryBillingCustom.length > 0);

        // Sempre sincroniza a data mais recente do metadado
        if (meta.lastUpdated) {
            try { localStorage.setItem(keys.lsDateKey, meta.lastUpdated); } catch (e) {}
        }

        // Se já temos exatamente esta versão carregada em memória ou no IndexedDB, não baixa novamente
        if (localSyncId === meta.syncId) {
            if (hasMemoryData) return;
            const cachedLocal = await idbGetDataset(keys.idbKey);
            if (cachedLocal && Array.isArray(cachedLocal) && cachedLocal.length > 0) {
                applyCloudDatasetLocally(isExtrato, cachedLocal, meta.lastUpdated, meta.syncId, false);
                return;
            }
        }

        // Evita downloads simultâneos duplicados da mesma versão
        if (inFlightCloudDownloads[keys.docId] === meta.syncId) {
            return;
        }
        inFlightCloudDownloads[keys.docId] = meta.syncId;

        try {
            const totalChunks = Number(meta.chunkCount) || 0;
            if (totalChunks <= 0) return;

            const parts = new Array(totalChunks);
            const batchSize = 6;
            for (let start = 0; start < totalChunks; start += batchSize) {
                const end = Math.min(start + batchSize, totalChunks);
                const promises = [];
                for (let i = start; i < end; i++) {
                    promises.push(
                        window.db.collection('settings').doc(`${keys.docId}_chunk_${i}`).get().then(snap => ({ i, snap }))
                    );
                }
                const results = await Promise.all(promises);
                for (const { i, snap } of results) {
                    if (!snap.exists) {
                        throw new Error(`Bloco ${i} ausente na nuvem`);
                    }
                    const d = snap.data();
                    if (d.syncId && d.syncId !== meta.syncId) {
                        throw new Error(`Upload em andamento na nuvem (bloco ${i} em atualização)`);
                    }
                    parts[i] = d.payload || '';
                }
            }

            const fullJson = parts.join('');
            const parsed = JSON.parse(fullJson);
            if (!Array.isArray(parsed) || parsed.length === 0) return;

            applyCloudDatasetLocally(isExtrato, parsed, meta.lastUpdated, meta.syncId, true);
        } catch (err) {
            console.warn(`Sincronização em nuvem (${keys.docId}) adiada:`, err);
        } finally {
            if (inFlightCloudDownloads[keys.docId] === meta.syncId) {
                delete inFlightCloudDownloads[keys.docId];
            }
        }
    }

    function applyCloudDatasetLocally(isExtrato, dataList, lastUpdated, syncId, persistToIdb) {
        const keys = getCloudDatasetKeys(isExtrato);
        if (isExtrato) {
            memoryExtratoCustom = dataList;
        } else {
            memoryBillingCustom = dataList;
        }

        if (lastUpdated) {
            try { localStorage.setItem(keys.lsDateKey, lastUpdated); } catch (e) {}
        }
        if (syncId) {
            try { localStorage.setItem(keys.lsSyncKey, syncId); } catch (e) {}
        }
        if (persistToIdb) {
            idbSetDataset(keys.idbKey, dataList);
            try {
                if (JSON.stringify(dataList).length < 1500000) {
                    localStorage.setItem(keys.lsDataKey, JSON.stringify(dataList));
                }
            } catch (e) {}
        }

        // Atualiza a tela de Indicadores conforme a visão ativa (Saldo, Faturamento ou Saldo X Faturamento)
        if (currentDatasetType === 'comparison') {
            billingMasterData = [...getBillingData(), ...getExtratoData()];
            computeLatestReportDate();
            populateAllIndCMS(false);
            if (isIndicatorsModuleInitialized) applyIndicatorsFilter();
        } else if (currentDatasetType === keys.typeName) {
            billingMasterData = dataList;
            computeLatestReportDate();
            populateAllIndCMS(false);
            if (isIndicatorsModuleInitialized) applyIndicatorsFilter();
        } else {
            computeLatestReportDate();
        }

        // Mantém o Dashboard Executivo sincronizado com os novos relatórios da nuvem
        if (typeof window.renderExecutiveDashboard === 'function') {
            window.renderExecutiveDashboard();
        }
    }

    function getExtratoData() {
        if (memoryExtratoCustom && Array.isArray(memoryExtratoCustom) && memoryExtratoCustom.length > 0) {
            return memoryExtratoCustom;
        }
        const savedVersion = localStorage.getItem('empresa_billing_version');
        if (savedVersion !== CURRENT_BILLING_VERSION) {
            return (window.INITIAL_EXTRATO_PEDIDOS_NEW_ERA && Array.isArray(window.INITIAL_EXTRATO_PEDIDOS_NEW_ERA)) ? [...window.INITIAL_EXTRATO_PEDIDOS_NEW_ERA] : [];
        }
        const savedCustom = localStorage.getItem('empresa_extrato_new_era_custom');
        let parsed = null;
        if (savedCustom) {
            try { parsed = JSON.parse(savedCustom); } catch(e) {}
        }
        if (parsed && Array.isArray(parsed) && parsed.length > 0 && parsed[0].prazo !== undefined) {
            memoryExtratoCustom = parsed;
            return parsed;
        }
        return (window.INITIAL_EXTRATO_PEDIDOS_NEW_ERA && Array.isArray(window.INITIAL_EXTRATO_PEDIDOS_NEW_ERA)) ? [...window.INITIAL_EXTRATO_PEDIDOS_NEW_ERA] : [];
    }

    function getBillingData() {
        initBillingMasterNfIndex();
        let data = null;
        if (memoryBillingCustom && Array.isArray(memoryBillingCustom) && memoryBillingCustom.length > 0) {
            data = memoryBillingCustom;
        } else {
            const savedCustom = localStorage.getItem('empresa_billing_new_era_custom');
            let parsed = null;
            if (savedCustom) {
                try {
                    parsed = JSON.parse(savedCustom);
                    if (Array.isArray(parsed) && parsed.length > 0 && !parsed[0].mod) {
                        try { localStorage.removeItem('empresa_billing_new_era_custom'); } catch(e) {}
                        parsed = null;
                    }
                } catch(e) {}
            }
            if (parsed && Array.isArray(parsed) && parsed.length > 0) {
                memoryBillingCustom = parsed;
                data = parsed;
            } else {
                data = (window.INITIAL_BILLING_NEW_ERA && Array.isArray(window.INITIAL_BILLING_NEW_ERA)) ? [...window.INITIAL_BILLING_NEW_ERA] : [];
            }
        }

        if (Array.isArray(data)) {
            data.forEach(item => {
                // Garante sempre o uso do Valor Total (Coluna AH / vg), nunca Valor Net (vn)
                if (item.vg !== undefined && item.vg !== null && Number(item.vg) !== 0) {
                    item.v = Number(item.vg);
                } else if (item.v === undefined || item.v === null) {
                    item.v = 0;
                }
                if (!isCleanValidNf(item.nf)) {
                    const recNf = getCleanNfNumber(item);
                    item.nf = isCleanValidNf(recNf) ? recNf : '';
                }
                if (!item.ped && item.nf) {
                    const pInfo = getPedidoInfoForNf(item.nf);
                    if (pInfo) {
                        item.ped = pInfo.ped;
                        item.pedExt = pInfo.pedExt;
                    }
                }
            });
        }
        return data;
    }

    window.getIndicatorsExtratoData = getExtratoData;
    window.getIndicatorsBillingData = getBillingData;

    function updateUploadButtonLabel(type) {
        const uploadBtn = document.getElementById('btn-upload-billing-header');
        if (!uploadBtn) return;
        if (type === 'extrato') {
            uploadBtn.style.display = 'inline-flex';
            uploadBtn.innerHTML = "<i class='bx bx-upload'></i> Atualizar Saldo (.xlsx)";
            uploadBtn.title = "Importar ou atualizar planilha de Saldo / Extrato de Pedidos (.xlsx)";
        } else if (type === 'billing') {
            uploadBtn.style.display = 'inline-flex';
            uploadBtn.innerHTML = "<i class='bx bx-upload'></i> Atualizar Faturamento (.xlsx)";
            uploadBtn.title = "Importar ou atualizar planilha de Faturamento (.xlsx)";
        } else {
            // Aba Saldo X Faturamento: Oculta o botão de importação para não confundir as planilhas
            uploadBtn.style.display = 'none';
        }
    }

    // --------------------------------------------------------------------------
    // NAVEGAÇÃO ENTRE SUB-ABAS DOS INDICADORES
    // --------------------------------------------------------------------------
    window.switchIndicatorsSubTab = function(tabKey) {
        const validTabs = ['overview', 'confronto', 'recorrencia', 'produtos', 'auditoria'];
        if (!tabKey || !validTabs.includes(tabKey)) {
            tabKey = sessionStorage.getItem('empresa_indicators_subtab') || 'overview';
        }
        if (!validTabs.includes(tabKey)) tabKey = 'overview';

        sessionStorage.setItem('empresa_indicators_subtab', tabKey);

        validTabs.forEach(t => {
            const btn = document.getElementById('btn-subtab-' + t);
            if (btn) {
                if (t === tabKey) {
                    btn.classList.add('active');
                } else {
                    btn.classList.remove('active');
                }
            }
            const pane = document.getElementById('subtab-pane-' + t);
            if (pane) {
                if (t === tabKey) {
                    pane.classList.add('active');
                } else {
                    pane.classList.remove('active');
                }
            }
        });

        // Garantir visibilidade interna dos containers quando a respectiva sub-aba for aberta
        const compTables = document.getElementById('comparison-tables-section');
        if (compTables) compTables.style.display = 'block';

        const compAging = document.getElementById('comparison-aging-section');
        if (compAging) compAging.style.display = 'block';

        const auditSec = document.getElementById('indicators-audit-section');
        if (auditSec) auditSec.style.display = 'block';

        const stdProdSec = document.getElementById('std-products-ranking-section');
        const compProdSec = document.getElementById('comparison-products-section');
        if (stdProdSec && compProdSec) {
            if (currentDatasetType === 'comparison') {
                stdProdSec.style.display = 'none';
                compProdSec.style.display = 'block';
            } else {
                stdProdSec.style.display = 'block';
                compProdSec.style.display = 'none';
            }
        }

        // Se abriu a sub-aba de Confronto, assegurar renderização imediata com os dados filtrados
        if (tabKey === 'confronto') {
            if (currentCompSubTab === 'cnpj') {
                if (typeof renderCompCnpjTable === 'function') renderCompCnpjTable();
            } else if (currentCompSubTab === 'month') {
                if (typeof renderCompMonthTable === 'function') renderCompMonthTable();
            } else if (currentCompSubTab === 'date') {
                if (typeof renderCompDateTable === 'function') renderCompDateTable();
            } else if (currentCompSubTab === 'product') {
                if (typeof renderCompProductTable === 'function') renderCompProductTable();
            }
        }

        // Redimensionar gráficos das sub-abas para evitar achatamento do canvas após display: none
        setTimeout(() => {
            try {
                if (tabKey === 'overview') {
                    if (chartComparisonInstance && typeof chartComparisonInstance.resize === 'function') chartComparisonInstance.resize();
                    if (chartCompMonthlyInstance && typeof chartCompMonthlyInstance.resize === 'function') chartCompMonthlyInstance.resize();
                    if (chartCompDailyInstance && typeof chartCompDailyInstance.resize === 'function') chartCompDailyInstance.resize();
                    if (chartCompClassesInstance && typeof chartCompClassesInstance.resize === 'function') chartCompClassesInstance.resize();
                    if (chartBrandRevenueInstance && typeof chartBrandRevenueInstance.resize === 'function') chartBrandRevenueInstance.resize();
                    if (chartMonthlyRevenueInstance && typeof chartMonthlyRevenueInstance.resize === 'function') chartMonthlyRevenueInstance.resize();
                    if (chartDivisionRevenueInstance && typeof chartDivisionRevenueInstance.resize === 'function') chartDivisionRevenueInstance.resize();
                    if (chartGroupRevenueInstance && typeof chartGroupRevenueInstance.resize === 'function') chartGroupRevenueInstance.resize();
                } else if (tabKey === 'recorrencia') {
                    if (chartCompAgingInstance && typeof chartCompAgingInstance.resize === 'function') {
                        chartCompAgingInstance.resize();
                    }
                }
            } catch (errResize) {
                console.warn('[Indicators] Erro ao redimensionar gráficos da sub-aba:', errResize);
            }
        }, 60);
    };

    window.switchIndicatorsDataset = function(type) {
        updateUploadButtonLabel(type);
        if (!['billing', 'extrato', 'comparison'].includes(type)) type = 'extrato';
        currentDatasetType = type;
        localStorage.setItem('empresa_indicators_dataset_type', type);

        // Atualizar estado visual dos botões de seleção de dataset
        const btnExtrato = document.getElementById('btn-dataset-extrato');
        const btnBilling = document.getElementById('btn-dataset-billing');
        const btnComp = document.getElementById('btn-dataset-comparison');
        if (btnExtrato) {
            btnExtrato.style.background = type === 'extrato' ? 'var(--accent-color, #3b82f6)' : 'transparent';
            btnExtrato.style.color = type === 'extrato' ? '#ffffff' : 'var(--text-secondary)';
        }
        if (btnBilling) {
            btnBilling.style.background = type === 'billing' ? 'var(--accent-color, #3b82f6)' : 'transparent';
            btnBilling.style.color = type === 'billing' ? '#ffffff' : 'var(--text-secondary)';
        }
        if (btnComp) {
            btnComp.style.background = type === 'comparison' ? 'var(--accent-color, #3b82f6)' : 'transparent';
            btnComp.style.color = type === 'comparison' ? '#ffffff' : 'var(--text-secondary)';
        }

        // Alternar visibilidade das seções do dashboard
        const indChartsSec = document.getElementById('indicators-charts-section');
        const indRankSec = document.getElementById('indicators-rankings-section');
        const indAuditSec = document.getElementById('indicators-audit-section');
        const compChartsSec = document.getElementById('comparison-charts-section');
        const compTablesSec = document.getElementById('comparison-tables-section');
        const compAgingSec = document.getElementById('comparison-aging-section');
        const compProdSec = document.getElementById('comparison-products-section');

        if (type === 'comparison') {
            if (indChartsSec) indChartsSec.style.display = 'none';
            if (compChartsSec) compChartsSec.style.display = 'grid';
            if (indRankSec) indRankSec.style.display = 'block';
            if (compTablesSec) compTablesSec.style.display = 'block';
            if (compAgingSec) compAgingSec.style.display = 'block';
            if (compProdSec) compProdSec.style.display = 'block';
            billingMasterData = [...getBillingData(), ...getExtratoData()];
        } else {
            if (indChartsSec) indChartsSec.style.display = 'grid';
            if (compChartsSec) compChartsSec.style.display = 'none';
            if (indRankSec) indRankSec.style.display = 'block';
            if (compTablesSec) compTablesSec.style.display = 'block';
            if (compAgingSec) compAgingSec.style.display = 'block';

            if (type === 'extrato') {
                billingMasterData = getExtratoData();
            } else {
                billingMasterData = getBillingData();
            }
        }

        computeLatestReportDate();

        // Preservar datas já definidas pelo usuário caso existam
        const startInput = document.getElementById('filter-ind-start-date');
        const endInput = document.getElementById('filter-ind-end-date');
        if (startInput && !startInput.value) {
            const def = getDefaultPeriod();
            startInput.value = def.start;
        }
        if (endInput && !endInput.value) {
            const def = getDefaultPeriod();
            endInput.value = def.end;
        }

        // Popula as opções preservando rigorosamente as escolhas do usuário
        populateAllIndCMS(false);
        applyIndicatorsFilter();
    };

    window.onKpiDisplayModeChange = function(mode) {
        if (!['both', 'values', 'pieces'].includes(mode)) mode = 'both';
        currentKpiDisplayMode = mode;
        try {
            localStorage.setItem('empresa_indicators_kpi_mode', mode);
        } catch (e) {
            console.warn('Erro ao salvar empresa_indicators_kpi_mode:', e);
        }

        // Sincronizar select no filtro
        const sel = document.getElementById('filter-ind-kpi-mode');
        if (sel && sel.value !== mode) sel.value = mode;

        // Sincronizar botões rápidos de alternância
        document.querySelectorAll('.btn-kpi-mode').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mode === mode);
        });

        applyIndicatorsFilter();
    };

    let latestReportDate = '08/10/2026';

    function computeLatestReportDate() {
        if (currentDatasetType === 'comparison') {
            const extDate = localStorage.getItem('empresa_extrato_last_updated') || window.EXTRATO_LAST_UPDATED || '03/11/2026';
            const billDate = localStorage.getItem('empresa_billing_last_updated') || window.BILLING_LAST_UPDATED || '31/10/2026';
            latestReportDate = `${extDate} / ${billDate}`;
        } else if (currentDatasetType === 'extrato') {
            const saved = localStorage.getItem('empresa_extrato_last_updated');
            latestReportDate = saved || window.EXTRATO_LAST_UPDATED || '03/11/2026';
        } else {
            const saved = localStorage.getItem('empresa_billing_last_updated');
            latestReportDate = saved || window.BILLING_LAST_UPDATED || '31/10/2026';
        }
    }

    window.setRankingLimit = function(limit) {
        rankingDisplayLimit = (limit === 'all') ? 'all' : parseInt(limit, 10);
        const sel1 = document.getElementById('ranking-limit-select');
        const sel2 = document.getElementById('ranking-limit-select-products');
        if (sel1) sel1.value = limit;
        if (sel2) sel2.value = limit;
        if (billingFilteredData) {
            const clientsMap = buildClientsMap();
            renderRankings(billingFilteredData, clientsMap);
        }
    };

    // Instâncias de gráficos Chart.js
    let chartDailyInstance = null;
    let chartMonthlyInstance = null;
    let chartGroupInstance = null;
    let chartCommercialGroupInstance = null;
    let chartComparisonInstance = null;
    let currentComparisonMetric = 'monthly';

    // Utilitário de formatação de moeda brasileira R$
    const currencyFormatter = new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

    const numberFormatter = new Intl.NumberFormat('pt-BR');

    window.formatBRL = function(val) {
        return currencyFormatter.format(val || 0);
    };

    function cleanDigits(str) {
        if (!str) return '';
        return str.toString().replace(/\D/g, '');
    }

    function parseDateBR(str) {
        if (!str) return null;
        // Espera DD/MM/AAAA ou DD/MM/AAAA HH:MM:SS
        const parts = str.split(' ')[0].split('/');
        if (parts.length === 3) {
            const day = parseInt(parts[0], 10);
            const month = parseInt(parts[1], 10) - 1;
            const year = parseInt(parts[2], 10);
            return new Date(year, month, day);
        }
        return null;
    }

    function formatDateISO(d) {
        if (!d || isNaN(d.getTime())) return '';
        const y = d.getFullYear();
        const m = (d.getMonth() + 1).toString().padStart(2, '0');
        const day = d.getDate().toString().padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function getDefaultPeriod() {
        const now = new Date();
        let curYear = now.getFullYear().toString();
        if (availableYears && availableYears.length > 0 && !availableYears.includes(curYear)) {
            curYear = availableYears[0];
        } else if (!availableYears || availableYears.length === 0) {
            curYear = '2026';
        }
        const curSemester = (now.getMonth() >= 6) ? '2' : '1';
        const start = curSemester === '1' ? `${curYear}-01-01` : `${curYear}-07-01`;
        const end = curSemester === '1' ? `${curYear}-06-30` : `${curYear}-12-31`;
        return { curYear, curSemester, start, end };
    }

    // Inicialização do Módulo de Indicadores
    
    // --------------------------------------------------------------------------
    // DRAG AND DROP & ORDEM PERSONALIZADA DOS CARDS DE KPIS
    // --------------------------------------------------------------------------
    const DEFAULT_KPI_ORDER = [
        'kpi-card-orders',
        'kpi-card-total',
        'kpi-card-pieces',
        'kpi-card-canceled',
        'kpi-card-packaged',
        'kpi-card-ticket',
        'kpi-card-commercial',
        'kpi-card-clients',
        'kpi-card-groups',
        'kpi-card-days-no-billing',
        'kpi-card-coverage',
        'kpi-card-month',
        'kpi-card-day'
    ];

    window.applyKpiCardsOrder = function() {
        const grid = document.querySelector('.indicators-kpis-grid');
        if (!grid) return;

        let savedOrder = null;
        try {
            const raw = localStorage.getItem('empresa_indicators_kpi_order');
            if (raw) {
                const parsed = JSON.parse(raw);
                // Se for a ordem incorreta anterior que começava com kpi-card-total ou sem kpi-card-orders/commercial, limpa e restaura o padrão Saldo X Faturamento
                if (Array.isArray(parsed) && (parsed[0] === 'kpi-card-total' || !parsed.includes('kpi-card-orders') || !parsed.includes('kpi-card-commercial'))) {
                    localStorage.removeItem('empresa_indicators_kpi_order');
                } else if (Array.isArray(parsed) && parsed.length > 0) {
                    savedOrder = parsed;
                }
            }
        } catch(e) {}

        const order = (Array.isArray(savedOrder) && savedOrder.length > 0) ? [...savedOrder] : [...DEFAULT_KPI_ORDER];
        DEFAULT_KPI_ORDER.forEach(cardId => {
            if (!order.includes(cardId)) {
                order.push(cardId);
            }
        });

        order.forEach(cardId => {
            const card = document.getElementById(cardId);
            if (card && card.parentElement === grid) {
                grid.appendChild(card);
            }
        });
    };

    window.resetKpiCardsOrder = function() {
        localStorage.removeItem('empresa_indicators_kpi_order');
        window.applyKpiCardsOrder();
        if (window.showNotification) {
            window.showNotification('Posição dos cards restaurada para o padrão original!', 'info');
        }
    };

    let draggedKpiCard = null;
    let kpiDragGlobalMouseUpBound = false;

    function setupKpiCardsDragAndDrop() {
        const grid = document.querySelector('.indicators-kpis-grid');
        if (!grid) return;

        if (!kpiDragGlobalMouseUpBound) {
            kpiDragGlobalMouseUpBound = true;
            document.addEventListener('mouseup', () => {
                if (!draggedKpiCard) {
                    document.querySelectorAll('.indicators-kpis-grid .kpi-card[draggable="true"]').forEach(c => {
                        c.setAttribute('draggable', 'false');
                    });
                }
            });
        }

        const cards = grid.querySelectorAll('.kpi-card');
        cards.forEach(card => {
            // Mantém draggable="false" por padrão para permitir selecionar e copiar texto livremente
            card.setAttribute('draggable', 'false');

            const header = card.querySelector('.kpi-header');
            let handle = header ? header.querySelector('.kpi-drag-handle') : null;
            if (header && !handle) {
                handle = document.createElement('div');
                handle.className = 'kpi-drag-handle';
                handle.innerHTML = `<i class='bx bx-dots-vertical-rounded'></i>`;
                header.insertBefore(handle, header.firstChild);
            }
            if (handle) {
                handle.title = 'Segure e arraste pelos 3 pontinhos para reposicionar este card';
                handle.onmousedown = function() {
                    card.setAttribute('draggable', 'true');
                };
                handle.onmouseup = function() {
                    if (!draggedKpiCard) {
                        card.setAttribute('draggable', 'false');
                    }
                };
            }

            card.ondragstart = function(e) {
                if (this.getAttribute('draggable') !== 'true') {
                    e.preventDefault();
                    return false;
                }
                draggedKpiCard = this;
                this.classList.add('kpi-dragging');
                e.dataTransfer.effectAllowed = 'move';
                try { e.dataTransfer.setData('text/plain', this.id); } catch(err) {}
            };

            card.ondragover = function(e) {
                if (!draggedKpiCard) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (this !== draggedKpiCard) {
                    this.classList.add('kpi-drag-over');
                }
            };

            card.ondragleave = function(e) {
                this.classList.remove('kpi-drag-over');
            };

            card.ondrop = function(e) {
                if (!draggedKpiCard) return;
                e.preventDefault();
                this.classList.remove('kpi-drag-over');
                if (this === draggedKpiCard) return;

                const parentGrid = this.parentElement;
                if (!parentGrid) return;

                const rect = this.getBoundingClientRect();
                const isAfter = (e.clientX > rect.left + rect.width / 2);

                if (isAfter) {
                    parentGrid.insertBefore(draggedKpiCard, this.nextSibling);
                } else {
                    parentGrid.insertBefore(draggedKpiCard, this);
                }

                const newOrder = Array.from(parentGrid.querySelectorAll('.kpi-card')).map(c => c.id);
                localStorage.setItem('empresa_indicators_kpi_order', JSON.stringify(newOrder));

                if (window.showNotification) {
                    window.showNotification('Posição dos cards salva!', 'success');
                }
            };

            card.ondragend = function(e) {
                this.setAttribute('draggable', 'false');
                this.classList.remove('kpi-dragging');
                grid.querySelectorAll('.kpi-card').forEach(c => {
                    c.classList.remove('kpi-drag-over', 'kpi-dragging');
                    c.setAttribute('draggable', 'false');
                });
                draggedKpiCard = null;
            };
        });
    }

    // --------------------------------------------------------------------------
    // MODO "VER TEXTO" SELECIONÁVEL PARA TODOS OS GRÁFICOS (CHART.JS)
    // --------------------------------------------------------------------------
    const openChartTextViews = new Set();

    function getChartVisualWrapper(canvas) {
        if (!canvas) return null;
        if (canvas.id === 'chart-comp-aging') {
            return document.getElementById('aging-chart-scroll-wrapper') || canvas.closest('.chart-canvas-container');
        }
        return canvas.closest('.chart-canvas-container');
    }

    function getChartTextCategoryLabel(canvasId) {
        if (canvasId === 'chart-daily-revenue' || canvasId === 'chart-comp-daily') return 'Data';
        if (canvasId === 'chart-monthly-revenue' || canvasId === 'chart-comp-monthly') return 'Mês';
        if (canvasId === 'chart-group-revenue') return 'Grupo Real';
        if (canvasId === 'chart-comp-classes') return 'Divisão / Classe';
        if (canvasId === 'chart-comp-aging') {
            return (typeof agingChartViewMode !== 'undefined' && agingChartViewMode === 'dist')
                ? 'Faixa de Inatividade'
                : 'Cliente / Loja';
        }
        if (canvasId === 'chart-comparison') return 'Categoria';
        return 'Item';
    }

    function formatChartTextValue(canvasId, datasetLabel, rawVal) {
        if (rawVal === null || rawVal === undefined || rawVal === '' || isNaN(Number(rawVal))) return '-';
        const num = Number(rawVal);
        const lbl = String(datasetLabel || '').toLowerCase();

        if (lbl.includes('dias')) {
            return `${numberFormatter.format(num)} ${num === 1 ? 'dia' : 'dias'}`;
        }
        if (lbl.includes('loja') || lbl.includes('cliente')) {
            return `${numberFormatter.format(num)} ${num === 1 ? 'loja' : 'lojas'}`;
        }
        if (lbl.includes('%')) {
            return `${num.toFixed(1).replace('.', ',')}%`;
        }
        if (
            lbl.includes('peça') ||
            lbl.includes('pçs') ||
            lbl.includes('(un)') ||
            (canvasId === 'chart-comparison' && currentKpiDisplayMode === 'pieces')
        ) {
            return `${numberFormatter.format(num)} pçs`;
        }
        return formatBRL(num);
    }

    function renderChartTextViewPanel(canvasId) {
        const canvas = document.getElementById(canvasId);
        if (!canvas) return;
        const wrapper = getChartVisualWrapper(canvas);
        if (!wrapper) return;

        let panel = document.getElementById(`chart-text-view-${canvasId}`);
        if (!panel) {
            panel = document.createElement('div');
            panel.id = `chart-text-view-${canvasId}`;
            panel.className = 'chart-text-view-panel';
            panel.style.display = 'none';
            wrapper.insertAdjacentElement('afterend', panel);
        }

        const chart = (window.Chart && typeof window.Chart.getChart === 'function')
            ? window.Chart.getChart(canvas)
            : null;

        if (!chart || !chart.data || !Array.isArray(chart.data.labels) || chart.data.labels.length === 0) {
            panel.innerHTML = `<div class="chart-text-empty">Nenhum dado disponível neste gráfico para os filtros atuais.</div>`;
            return;
        }

        const labels = chart.data.labels;
        const visibleDatasets = (chart.data.datasets || []).filter((ds, idx) => {
            try {
                return chart.isDatasetVisible ? chart.isDatasetVisible(idx) : !ds.hidden;
            } catch (e) {
                return !ds.hidden;
            }
        });

        if (visibleDatasets.length === 0) {
            panel.innerHTML = `<div class="chart-text-empty">Todas as séries deste gráfico estão ocultas.</div>`;
            return;
        }

        const catHeader = getChartTextCategoryLabel(canvasId);
        const firstDsLabel = String(visibleDatasets[0].label || '').toLowerCase();
        const isDaysMetric = firstDsLabel.includes('dias');
        const showShareCol = visibleDatasets.length === 1 && !isDaysMetric && (
            canvasId === 'chart-group-revenue' ||
            (canvasId === 'chart-comp-aging' && typeof agingChartViewMode !== 'undefined' && agingChartViewMode === 'dist')
        );

        const colTotals = visibleDatasets.map(ds => {
            const arr = Array.isArray(ds.data) ? ds.data : [];
            return arr.reduce((acc, v) => acc + (isNaN(Number(v)) ? 0 : Number(v)), 0);
        });

        let html = `
            <div class="chart-text-hint">
                <i class='bx bx-selection'></i> Selecione qualquer texto ou número abaixo com o mouse e pressione <strong>Ctrl+C</strong> para copiar.
            </div>
            <div class="chart-text-table-wrap">
                <table class="chart-text-table">
                    <thead>
                        <tr>
                            <th>${escapeHTML(catHeader)}</th>
                            ${visibleDatasets.map(ds => `<th class="num-col">${escapeHTML(ds.label || 'Valor')}</th>`).join('')}
                            ${showShareCol ? '<th class="num-col">% Part.</th>' : ''}
                        </tr>
                    </thead>
                    <tbody>
        `;

        labels.forEach((rawLabel, rowIdx) => {
            const labelText = Array.isArray(rawLabel) ? rawLabel.join(' ') : String(rawLabel ?? '-');
            html += `<tr><td class="cat-col">${escapeHTML(labelText)}</td>`;
            visibleDatasets.forEach((ds) => {
                const rawVal = Array.isArray(ds.data) ? ds.data[rowIdx] : null;
                html += `<td class="num-col font-mono">${escapeHTML(formatChartTextValue(canvasId, ds.label, rawVal))}</td>`;
            });
            if (showShareCol) {
                const rawVal = Array.isArray(visibleDatasets[0].data) ? Number(visibleDatasets[0].data[rowIdx] || 0) : 0;
                const total = colTotals[0] || 0;
                const pct = total > 0 ? (rawVal / total) * 100 : 0;
                html += `<td class="num-col font-mono">${pct.toFixed(1).replace('.', ',')}%</td>`;
            }
            html += `</tr>`;
        });

        html += `</tbody>`;

        if (labels.length > 1) {
            if (isDaysMetric) {
                const avgDays = Math.round(colTotals[0] / labels.length);
                html += `
                    <tfoot>
                        <tr>
                            <td class="cat-col">Média (${labels.length} itens)</td>
                            <td class="num-col font-mono">${escapeHTML(formatChartTextValue(canvasId, visibleDatasets[0].label, avgDays))}</td>
                        </tr>
                    </tfoot>
                `;
            } else {
                html += `
                    <tfoot>
                        <tr>
                            <td class="cat-col">Total</td>
                            ${visibleDatasets.map((ds, dsIdx) => `<td class="num-col font-mono">${escapeHTML(formatChartTextValue(canvasId, ds.label, colTotals[dsIdx]))}</td>`).join('')}
                            ${showShareCol ? '<td class="num-col font-mono">100,0%</td>' : ''}
                        </tr>
                    </tfoot>
                `;
            }
        }

        html += `</table></div>`;
        panel.innerHTML = html;
    }

    function refreshOpenChartTextView(canvasId) {
        if (!openChartTextViews.has(canvasId)) return;
        renderChartTextViewPanel(canvasId);
    }

    function refreshOpenChartTextViews() {
        openChartTextViews.forEach(canvasId => {
            renderChartTextViewPanel(canvasId);
        });
    }

    window.toggleChartTextView = function(canvasId, btnEl) {
        const canvas = document.getElementById(canvasId);
        if (!canvas) return;
        const wrapper = getChartVisualWrapper(canvas);
        if (!wrapper) return;

        const btn = btnEl || document.getElementById(`btn-text-${canvasId}`);

        if (openChartTextViews.has(canvasId)) {
            openChartTextViews.delete(canvasId);
            const panel = document.getElementById(`chart-text-view-${canvasId}`);
            if (panel) panel.style.display = 'none';
            wrapper.style.display = '';
            if (btn) {
                btn.classList.remove('active');
                btn.innerHTML = `<i class='bx bx-text'></i> <span>Ver Texto</span>`;
            }
            setTimeout(() => {
                const ch = (window.Chart && typeof window.Chart.getChart === 'function')
                    ? window.Chart.getChart(canvas)
                    : null;
                if (ch) ch.resize();
            }, 30);
        } else {
            openChartTextViews.add(canvasId);
            renderChartTextViewPanel(canvasId);
            const panel = document.getElementById(`chart-text-view-${canvasId}`);
            wrapper.style.display = 'none';
            if (panel) panel.style.display = 'block';
            if (btn) {
                btn.classList.add('active');
                btn.innerHTML = `<i class='bx bx-bar-chart-alt-2'></i> <span>Ver Gráfico</span>`;
            }
        }
    };

    window.initIndicatorsModule = function() {
        isIndicatorsModuleInitialized = true;
        const savedVersion = localStorage.getItem('empresa_billing_version');
        if (savedVersion !== CURRENT_BILLING_VERSION) {
            localStorage.removeItem('empresa_extrato_new_era_custom');
            localStorage.removeItem('empresa_extrato_last_updated');
            localStorage.removeItem('empresa_extrato_cloud_sync_id');
            localStorage.removeItem('empresa_billing_cloud_sync_id');
            localStorage.removeItem('empresa_indicators_kpi_order');
            localStorage.setItem('empresa_billing_version', CURRENT_BILLING_VERSION);
            idbRemoveDataset('empresa_extrato_new_era_custom');
            idbRemoveDataset('empresa_billing_new_era_custom');
        }






        currentDatasetType = localStorage.getItem('empresa_indicators_dataset_type') || 'extrato';
        updateUploadButtonLabel(currentDatasetType);

        // Atualizar estado visual dos botões de seleção de dataset
        const btnExtrato = document.getElementById('btn-dataset-extrato');
        const btnBilling = document.getElementById('btn-dataset-billing');
        const btnComp = document.getElementById('btn-dataset-comparison');
        if (btnExtrato) {
            btnExtrato.style.background = currentDatasetType === 'extrato' ? 'var(--accent-color, #3b82f6)' : 'transparent';
            btnExtrato.style.color = currentDatasetType === 'extrato' ? '#ffffff' : 'var(--text-secondary)';
        }
        if (btnBilling) {
            btnBilling.style.background = currentDatasetType === 'billing' ? 'var(--accent-color, #3b82f6)' : 'transparent';
            btnBilling.style.color = currentDatasetType === 'billing' ? '#ffffff' : 'var(--text-secondary)';
        }
        if (btnComp) {
            btnComp.style.background = currentDatasetType === 'comparison' ? 'var(--accent-color, #3b82f6)' : 'transparent';
            btnComp.style.color = currentDatasetType === 'comparison' ? '#ffffff' : 'var(--text-secondary)';
        }

        const indChartsSec = document.getElementById('indicators-charts-section');
        const indRankSec = document.getElementById('indicators-rankings-section');
        const indAuditSec = document.getElementById('indicators-audit-section');
        const compChartsSec = document.getElementById('comparison-charts-section');
        const compTablesSec = document.getElementById('comparison-tables-section');
        const compAgingSec = document.getElementById('comparison-aging-section');
        const compProdSec = document.getElementById('comparison-products-section');

        if (currentDatasetType === 'comparison') {
            if (indChartsSec) indChartsSec.style.display = 'none';
            if (compChartsSec) compChartsSec.style.display = 'grid';
            if (indRankSec) indRankSec.style.display = 'block';
            if (compTablesSec) compTablesSec.style.display = 'block';
            if (compAgingSec) compAgingSec.style.display = 'block';
            if (compProdSec) compProdSec.style.display = 'block';
        } else {
            if (indChartsSec) indChartsSec.style.display = 'grid';
            if (compChartsSec) compChartsSec.style.display = 'none';
            if (indRankSec) indRankSec.style.display = 'block';
            if (compTablesSec) compTablesSec.style.display = 'block';
            if (compAgingSec) compAgingSec.style.display = 'block';
        }

        try {
            if (currentDatasetType === 'comparison') {
                billingMasterData = [...getBillingData(), ...getExtratoData()];
            } else if (currentDatasetType === 'extrato') {
                billingMasterData = getExtratoData();
            } else {
                billingMasterData = getBillingData();
            }
        } catch (e) {
            console.error('Erro ao carregar dados de indicadores:', e);
            billingMasterData = window.INITIAL_EXTRATO_PEDIDOS_NEW_ERA || window.INITIAL_BILLING_NEW_ERA || [];
        }

        computeLatestReportDate();

        const def = getDefaultPeriod();
        const startInput = document.getElementById('filter-ind-start-date');
        const endInput = document.getElementById('filter-ind-end-date');
        if (startInput) startInput.value = def.start;
        if (endInput) endInput.value = def.end;

        populateAllIndCMS(true);
        window.applyKpiCardsOrder();
        setupKpiCardsDragAndDrop();
        window.switchIndicatorsSubTab();

        // Sincronizar configuração de exibição dos KPIs (Valores / Peças / Os Dois)
        const kpiModeSelect = document.getElementById('filter-ind-kpi-mode');
        if (kpiModeSelect) kpiModeSelect.value = currentKpiDisplayMode;
        document.querySelectorAll('.btn-kpi-mode').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mode === currentKpiDisplayMode);
        });

        // Ouvintes do Firestore em tempo real para sincronização fatiada na nuvem (todos os usuários e abas anônimas)
        if (window.db && !isFirestoreIndicatorsSyncBound) {
            isFirestoreIndicatorsSyncBound = true;

            window.db.collection('settings').doc('billing_new_era_meta').onSnapshot((doc) => {
                if (doc.exists) {
                    const meta = doc.data();
                    if (meta && meta.format === 'json_chunks_v1' && meta.chunkCount > 0 && meta.syncId) {
                        downloadDatasetFromFirestoreChunked(false, meta);
                    }
                }
            }, (err) => {
                console.warn('Ouvinte Firestore billing_new_era_meta:', err);
            });

            window.db.collection('settings').doc('extrato_new_era_meta').onSnapshot((doc) => {
                if (doc.exists) {
                    const meta = doc.data();
                    if (meta && meta.format === 'json_chunks_v1' && meta.chunkCount > 0 && meta.syncId) {
                        downloadDatasetFromFirestoreChunked(true, meta);
                    }
                }
            }, (err) => {
                console.warn('Ouvinte Firestore extrato_new_era_meta:', err);
            });
        }

        // Carregar dados salvos no IndexedDB de forma assíncrona (sem sobrescrever dados mais novos já baixados da nuvem)
        idbGetDataset('empresa_billing_new_era_custom').then(cached => {
            if (cached && Array.isArray(cached) && cached.length > 0 && (!memoryBillingCustom || memoryBillingCustom.length === 0)) {
                memoryBillingCustom = cached;
                if (currentDatasetType === 'billing') {
                    billingMasterData = cached;
                    computeLatestReportDate();
                    populateAllIndCMS(false);
                    applyIndicatorsFilter();
                } else if (currentDatasetType === 'comparison') {
                    billingMasterData = [...getBillingData(), ...getExtratoData()];
                    computeLatestReportDate();
                    populateAllIndCMS(false);
                    applyIndicatorsFilter();
                }
                if (typeof window.renderExecutiveDashboard === 'function') {
                    window.renderExecutiveDashboard();
                }
            }
        });

        idbGetDataset('empresa_extrato_new_era_custom').then(cached => {
            if (cached && Array.isArray(cached) && cached.length > 0 && (!memoryExtratoCustom || memoryExtratoCustom.length === 0)) {
                memoryExtratoCustom = cached;
                if (currentDatasetType === 'extrato') {
                    billingMasterData = cached;
                    computeLatestReportDate();
                    populateAllIndCMS(false);
                    applyIndicatorsFilter();
                } else if (currentDatasetType === 'comparison') {
                    billingMasterData = [...getBillingData(), ...getExtratoData()];
                    computeLatestReportDate();
                    populateAllIndCMS(false);
                    applyIndicatorsFilter();
                }
                if (typeof window.renderExecutiveDashboard === 'function') {
                    window.renderExecutiveDashboard();
                }
            }
        });
    };

    // -------------------------------------------------------------
    // CONTROLES DE MULTI-SELECT (POWER BI STYLE)
    // -------------------------------------------------------------
    window.toggleIndCMS = function(containerId, event) {
        if (event) event.stopPropagation();
        const container = document.getElementById(containerId);
        if (!container) return;
        const dropdown = container.querySelector('.ind-cms-dropdown');
        if (!dropdown) return;

        const isHidden = dropdown.classList.contains('hidden');
        window.closeAllIndCMS();
        if (isHidden) {
            container.classList.add('active');
            dropdown.classList.remove('hidden');
            const searchInput = dropdown.querySelector('.ind-cms-search-input');
            if (searchInput) {
                searchInput.value = '';
                const dim = containerId.replace('ind-cms-', '');
                window.filterIndCMSOptions(dim, '');
                setTimeout(() => searchInput.focus(), 60);
            }
        }
    };

    window.closeAllIndCMS = function() {
        document.querySelectorAll('.ind-cms').forEach(c => {
            c.classList.remove('active');
        });
        document.querySelectorAll('.ind-cms-dropdown').forEach(d => {
            d.classList.add('hidden');
        });
    };

    document.addEventListener('click', function(e) {
        if (!e.target.closest('.ind-cms')) {
            window.closeAllIndCMS();
        }
    });

    const indCMSSelectedSets = {
        'ped': new Set(),
        'nf': new Set(),
        'ref': new Set()
    };

    window.filterIndCMSOptions = function(dim, query) {
        if (indCMSSelectedSets[dim]) {
            renderDynamicIndCMSList(dim, query);
            return;
        }
        const list = document.getElementById('ind-cms-' + dim + '-list');
        if (!list) return;
        const q = (query || '').toLowerCase().trim();
        const cleanQ = cleanDigits(q);
        const options = list.querySelectorAll('.ind-cms-option');
        options.forEach(opt => {
            const text = opt.textContent.toLowerCase();
            const cnpjs = (opt.getAttribute('data-cnpjs') || '').toLowerCase();
            const searchData = (opt.getAttribute('data-search') || '').toLowerCase();
            const cleanCnpjs = cleanDigits(cnpjs);

            let matches = false;
            if (!q) {
                matches = true;
            } else if (text.includes(q) || (searchData && searchData.includes(q))) {
                matches = true;
            } else if (cnpjs && cnpjs.includes(q)) {
                matches = true;
            } else if (cleanQ && cleanCnpjs && cleanCnpjs.includes(cleanQ)) {
                matches = true;
            }

            opt.style.display = matches ? 'flex' : 'none';
        });
    };

    function syncDatesWithSelectedYears() {
        const selectedYears = getIndCMSSelectedValues('year');
        const startInput = document.getElementById('filter-ind-start-date');
        const endInput = document.getElementById('filter-ind-end-date');
        if (!startInput || !endInput) return;

        if (selectedYears.length > 0) {
            const yearNums = selectedYears.map(y => parseInt(y, 10)).filter(n => !isNaN(n));
            if (yearNums.length > 0) {
                const minYear = Math.min(...yearNums);
                const maxYear = Math.max(...yearNums);
                const selectedSemesters = getIndCMSSelectedValues('semester');
                let startMonthDay = '01-01';
                let endMonthDay = '12-31';
                if (selectedSemesters.length === 1) {
                    if (selectedSemesters[0] === '1') {
                        startMonthDay = '01-01';
                        endMonthDay = '06-30';
                    } else if (selectedSemesters[0] === '2') {
                        startMonthDay = '07-01';
                        endMonthDay = '12-31';
                    }
                }
                startInput.value = minYear + '-' + startMonthDay;
                endInput.value = maxYear + '-' + endMonthDay;
            }
        }
    }

    window.indCMSSelectAll = function(dim, selectAll) {
        if (indCMSSelectedSets[dim]) {
            if (!selectAll) {
                indCMSSelectedSets[dim].clear();
            } else {
                const list = document.getElementById('ind-cms-' + dim + '-list');
                if (list) {
                    list.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                        cb.checked = true;
                        indCMSSelectedSets[dim].add(cb.value);
                    });
                }
            }
            updateIndCMSLabel(dim);
            applyIndicatorsFilter();
            const searchInput = document.querySelector('#ind-cms-' + dim + '-dropdown .ind-cms-search-input');
            renderDynamicIndCMSList(dim, searchInput ? searchInput.value : '');
            return;
        }

        const list = document.getElementById('ind-cms-' + dim + '-list');
        if (!list) return;
        const checkboxes = list.querySelectorAll('input[type="checkbox"]:not(:disabled)');
        checkboxes.forEach(cb => {
            cb.checked = selectAll;
        });
        updateIndCMSLabel(dim);
        if (dim === 'year' || dim === 'semester') {
            syncDatesWithSelectedYears();
        }
        if (dim === 'client' || dim === 'group' || dim === 'group-real') {
            populatePedIndCMS(true);
            populateNfIndCMS(true);
            populateRefIndCMS(true);
        }
        applyIndicatorsFilter();
    };

    window.onIndCMSCheckboxChange = function(dim, val, isChecked) {
        if (indCMSSelectedSets[dim]) {
            if (val !== undefined && isChecked !== undefined) {
                if (isChecked) indCMSSelectedSets[dim].add(val.toString().trim());
                else indCMSSelectedSets[dim].delete(val.toString().trim());
            } else if (typeof event !== 'undefined' && event && event.target) {
                const tVal = event.target.value.toString().trim();
                if (event.target.checked) indCMSSelectedSets[dim].add(tVal);
                else indCMSSelectedSets[dim].delete(tVal);
            }
        }
        if (dim === 'year' || dim === 'semester') {
            syncDatesWithSelectedYears();
        }
        if (dim === 'client' || dim === 'group' || dim === 'group-real') {
            populatePedIndCMS(true);
            populateNfIndCMS(true);
            populateRefIndCMS(true);
        }
        updateIndCMSLabel(dim);
        applyIndicatorsFilter();
    };

    function getIndCMSSelectedValues(dim) {
        if (indCMSSelectedSets[dim]) {
            return Array.from(indCMSSelectedSets[dim]);
        }
        const list = document.getElementById('ind-cms-' + dim + '-list');
        if (!list) return [];
        const checkboxes = list.querySelectorAll('input[type="checkbox"]:checked');
        return Array.from(checkboxes).map(cb => cb.value);
    }

    function updateIndCMSLabel(dim) {
        const labelEl = document.getElementById('ind-cms-' + dim + '-label');
        if (!labelEl) return;

        const defaultLabels = {
            'brand': 'Todas as Marcas',
            'year': 'Todos os Anos',
            'semester': 'Todos os Semestres',
            'client': 'Todos os Clientes',
            'group': 'Todos os Grupos',
            'group-real': 'Todos os Grupos Reais',
            'class': 'Todas as Divisões',
            'ref': 'Todas as Referências',
            'ped': 'Todos os Pedidos',
            'nf': 'Todas as NFs'
        };

        if (indCMSSelectedSets[dim]) {
            const count = indCMSSelectedSets[dim].size;
            if (count === 0) {
                labelEl.textContent = defaultLabels[dim] || 'Todos';
                labelEl.title = defaultLabels[dim] || 'Todos';
            } else if (count === 1) {
                const singleVal = Array.from(indCMSSelectedSets[dim])[0];
                if (dim === 'ped') {
                    const ext = getPedidoExtForPed(singleVal);
                    labelEl.textContent = ext ? ('Ped: ' + singleVal + ' (Ext: ' + ext + ')') : ('Ped: ' + singleVal);
                } else if (dim === 'nf') {
                    labelEl.textContent = 'NF ' + singleVal;
                } else {
                    labelEl.textContent = singleVal;
                }
                labelEl.title = labelEl.textContent;
            } else {
                if (dim === 'ped') {
                    labelEl.innerHTML = count + ' pedidos <span class="ind-cms-badge">' + count + '</span>';
                } else if (dim === 'nf') {
                    labelEl.innerHTML = count + ' NFs <span class="ind-cms-badge">' + count + '</span>';
                } else if (dim === 'ref') {
                    labelEl.innerHTML = count + ' referências <span class="ind-cms-badge">' + count + '</span>';
                }
                labelEl.title = count + ' itens selecionados';
            }
            return;
        }

        const list = document.getElementById('ind-cms-' + dim + '-list');
        if (!list) return;

        const allCheckboxes = list.querySelectorAll('input[type="checkbox"]:not(:disabled)');
        const checkedCheckboxes = list.querySelectorAll('input[type="checkbox"]:checked');
        const count = checkedCheckboxes.length;
        const total = allCheckboxes.length;

        if (count === 0 || count === total) {
            labelEl.textContent = defaultLabels[dim] || 'Todos';
            labelEl.title = defaultLabels[dim] || 'Todos';
        } else if (count === 1) {
            if (dim === 'semester') {
                const val = checkedCheckboxes[0].value;
                const semText = val === '1' ? '1\u00BA Semestre' : '2\u00BA Semestre';
                labelEl.textContent = semText;
                labelEl.title = semText;
            } else {
                const span = checkedCheckboxes[0].closest('label').querySelector('.ind-cms-option-label') || checkedCheckboxes[0].closest('label');
                const fullText = span.textContent.trim();
                labelEl.textContent = fullText;
                labelEl.title = fullText;
            }
        } else {
            if (dim === 'client') {
                labelEl.innerHTML = count + ' lojas selecionadas <span class="ind-cms-badge">' + count + '</span>';
            } else if (dim === 'year') {
                const yearVals = Array.from(checkedCheckboxes).map(c => c.value).sort();
                labelEl.textContent = yearVals.join(', ');
            } else if (dim === 'semester') {
                labelEl.textContent = 'Todos os Semestres';
            } else if (dim === 'group' || dim === 'group-real') {
                labelEl.innerHTML = count + ' grupos <span class="ind-cms-badge">' + count + '</span>';
            } else if (dim === 'class') {
                labelEl.innerHTML = count + ' divisões <span class="ind-cms-badge">' + count + '</span>';
            } else {
                labelEl.innerHTML = (defaultLabels[dim] || 'Filtro') + ' <span class="ind-cms-badge">' + count + '</span>';
            }
            labelEl.title = count + ' itens selecionados';
        }
    }

        function getClientCombinedName(item, clientsMap) {
        const clientMatch = resolveClientForItem(item, clientsMap);
        let fantasia = '';
        let razao = '';

        if (clientMatch) {
            fantasia = (clientMatch['FANTASIA'] || clientMatch['NOME FANTASIA'] || '').toString().trim();
            razao = (clientMatch['RAZAO SOCIAL'] || clientMatch['RAZÃO SOCIAL'] || '').toString().trim();
        }

        if (!fantasia && item.f) fantasia = item.f.trim();
        if (!razao && item.z) razao = item.z.trim();

        if (fantasia && razao && fantasia.toUpperCase() !== razao.toUpperCase()) {
            return `${fantasia} - ${razao}`;
        }
        return fantasia || razao || 'Cliente sem cadastro';
    }

    // Popula todas as listas de seleção múltipla
    function populateAllIndCMS(isInitial = false) {
        const def = getDefaultPeriod();
        const clientsMap = buildClientsMap();

        // Capturar seleções ativas para preservá-las na recarga dos itens
        const prevSelectedYears = getIndCMSSelectedValues('year');
        const prevSelectedClients = getIndCMSSelectedValues('client');
        const prevSelectedGroups = getIndCMSSelectedValues('group');
        const prevSelectedGroupReals = getIndCMSSelectedValues('group-real');
        const prevSelectedClasses = getIndCMSSelectedValues('class');

        // 1. ANOS
        const yearList = document.getElementById('ind-cms-year-list');
        if (yearList) {
            const yearsSet = new Set();
            billingMasterData.forEach(item => {
                if (item.a) {
                    yearsSet.add(item.a.toString());
                } else if (item.d) {
                    const parts = item.d.split('/');
                    if (parts.length === 3) yearsSet.add(parts[2]);
                }
            });
            availableYears = Array.from(yearsSet).sort().reverse();
            let yearHtml = '';
            availableYears.forEach(y => {
                const isChecked = isInitial ? (y === def.curYear) : prevSelectedYears.includes(y);
                yearHtml += `
                    <label class="ind-cms-option">
                        <input type="checkbox" value="${y}" ${isChecked ? 'checked' : ''} onchange="onIndCMSCheckboxChange('year')">
                        <span class="ind-cms-option-label">${y}</span>
                    </label>
                `;
            });
            yearList.innerHTML = yearHtml;
            updateIndCMSLabel('year');
        }

        // 2. SEMESTRES
        const semList = document.getElementById('ind-cms-semester-list');
        if (semList && isInitial) {
            semList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                cb.checked = (cb.value === def.curSemester);
            });
        }
        updateIndCMSLabel('semester');

        // 3. MARCAS
        updateIndCMSLabel('brand');

        // 4. CLIENTES (Junção Fantasia - Razão Social com indexação de CNPJ para busca)
        const clientList = document.getElementById('ind-cms-client-list');
        if (clientList) {
            const clientInfoMap = new Map();
            const baseClients = getActiveClientsList();

            baseClients.forEach(c => {
                const fant = (c['FANTASIA'] || c['NOME FANTASIA'] || '').toString().trim();
                const raz = (c['RAZAO SOCIAL'] || c['RAZÃO SOCIAL'] || '').toString().trim();
                let comb = '';
                if (fant && raz && fant.toUpperCase() !== raz.toUpperCase()) {
                    comb = `${fant} - ${raz}`;
                } else {
                    comb = fant || raz;
                }
                if (!comb) return;

                if (!clientInfoMap.has(comb)) {
                    clientInfoMap.set(comb, { name: comb, cnpjs: new Set() });
                }
                const rawCnpj = (c['CNPJ'] || '').toString();
                const cleanC = cleanDigits(rawCnpj);
                if (cleanC) {
                    clientInfoMap.get(comb).cnpjs.add(cleanC);
                    clientInfoMap.get(comb).cnpjs.add(formatCNPJMask(cleanC.padStart(14, '0')));
                }
            });

            billingMasterData.forEach(item => {
                const comb = getClientCombinedName(item, clientsMap);
                if (comb && comb !== 'Cliente sem cadastro') {
                    if (!clientInfoMap.has(comb)) {
                        clientInfoMap.set(comb, { name: comb, cnpjs: new Set() });
                    }
                    if (item.c) {
                        const cleanC = cleanDigits(item.c);
                        if (cleanC) {
                            clientInfoMap.get(comb).cnpjs.add(cleanC);
                            clientInfoMap.get(comb).cnpjs.add(formatCNPJMask(cleanC.padStart(14, '0')));
                        }
                    }
                    const clientMatch = resolveClientForItem(item, clientsMap);
                    if (clientMatch && clientMatch['CNPJ']) {
                        const cleanC = cleanDigits(clientMatch['CNPJ']);
                        if (cleanC) {
                            clientInfoMap.get(comb).cnpjs.add(cleanC);
                            clientInfoMap.get(comb).cnpjs.add(formatCNPJMask(cleanC.padStart(14, '0')));
                        }
                    }
                }
            });

            const sortedClients = Array.from(clientInfoMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
            let clientHtml = '';
            sortedClients.forEach(c => {
                const cnpjsStr = Array.from(c.cnpjs).join(' ');
                const isChecked = !isInitial && prevSelectedClients.includes(c.name);
                clientHtml += `
                    <label class="ind-cms-option" title="${escapeHTML(c.name)}" data-cnpjs="${escapeHTML(cnpjsStr)}">
                        <input type="checkbox" value="${escapeHTML(c.name)}" ${isChecked ? 'checked' : ''} onchange="onIndCMSCheckboxChange('client')">
                        <span class="ind-cms-option-label">${escapeHTML(c.name)}</span>
                    </label>
                `;
            });
            clientList.innerHTML = clientHtml;
            updateIndCMSLabel('client');
        }

        // 5. GRUPO
        const groupList = document.getElementById('ind-cms-group-list');
        if (groupList) {
            const groupsSet = new Set();
            billingMasterData.forEach(item => {
                const clientMatch = resolveClientForItem(item, clientsMap);
                const g = (clientMatch && clientMatch['GRUPO']) ? clientMatch['GRUPO'].trim() : (item.g || item.r || '');
                if (g && g !== '-' && g !== 'None') groupsSet.add(g);
            });
            const sortedGroups = Array.from(groupsSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
            let groupHtml = '';
            sortedGroups.forEach(g => {
                const isChecked = !isInitial && prevSelectedGroups.includes(g);
                groupHtml += `
                    <label class="ind-cms-option" title="${escapeHTML(g)}">
                        <input type="checkbox" value="${escapeHTML(g)}" ${isChecked ? 'checked' : ''} onchange="onIndCMSCheckboxChange('group')">
                        <span class="ind-cms-option-label">${escapeHTML(g)}</span>
                    </label>
                `;
            });
            groupList.innerHTML = groupHtml;
            updateIndCMSLabel('group');
        }

        // 6. GRUPO REAL
        const groupRealList = document.getElementById('ind-cms-group-real-list');
        if (groupRealList) {
            const groupRealsSet = new Set();
            billingMasterData.forEach(item => {
                const clientMatch = resolveClientForItem(item, clientsMap);
                const gr = (clientMatch && (clientMatch['GRUPO REAL'] || clientMatch['GRUPO'])) 
                    ? (clientMatch['GRUPO REAL'] || clientMatch['GRUPO']).trim() 
                    : (item.gr || item.g || item.r || '');
                if (gr && gr !== '-' && gr !== 'None') groupRealsSet.add(gr);
            });
            const sortedGroupReals = Array.from(groupRealsSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
            let groupRealHtml = '';
            sortedGroupReals.forEach(gr => {
                const isChecked = !isInitial && prevSelectedGroupReals.includes(gr);
                groupRealHtml += `
                    <label class="ind-cms-option" title="${escapeHTML(gr)}">
                        <input type="checkbox" value="${escapeHTML(gr)}" ${isChecked ? 'checked' : ''} onchange="onIndCMSCheckboxChange('group-real')">
                        <span class="ind-cms-option-label">${escapeHTML(gr)}</span>
                    </label>
                `;
            });
            groupRealList.innerHTML = groupRealHtml;
            updateIndCMSLabel('group-real');
        }

        // 7. DIVISÃO / CLASSE
        const classList = document.getElementById('ind-cms-class-list');
        if (classList) {
            const classesSet = new Set();
            billingMasterData.forEach(item => {
                if (item.cl && item.cl.trim() && item.cl !== '-' && item.cl !== 'None') {
                    classesSet.add(item.cl.trim());
                }
            });
            const sortedClasses = Array.from(classesSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
            let classHtml = '';
            sortedClasses.forEach(c => {
                const isChecked = !isInitial && prevSelectedClasses.includes(c);
                classHtml += `
                    <label class="ind-cms-option" title="${escapeHTML(c)}">
                        <input type="checkbox" value="${escapeHTML(c)}" ${isChecked ? 'checked' : ''} onchange="onIndCMSCheckboxChange('class')">
                        <span class="ind-cms-option-label">${escapeHTML(c)}</span>
                    </label>
                `;
            });
            classList.innerHTML = classHtml;
            updateIndCMSLabel('class');
        }

        // 8. REFERÊNCIA (PRODUTO)
        populateRefIndCMS(false);

        // 9. PEDIDO (UNIFICADO INTERNO E EXTERNO - ON DEMAND)
        populatePedIndCMS(false);

        // 10. NOTA FISCAL (ON DEMAND)
        populateNfIndCMS(false);
    }

    // Popula o filtro de Referências (SKU / Produto)
    function getDynamicCandidateItems() {
        const selectedClients = getIndCMSSelectedValues('client');
        const selectedGroups = getIndCMSSelectedValues('group');
        const selectedGroupReals = getIndCMSSelectedValues('group-real');
        const clientsMap = (typeof buildClientsMap === 'function') ? buildClientsMap() : null;

        let candidateItems = billingMasterData || [];
        if (selectedClients.length > 0 && clientsMap) {
            candidateItems = candidateItems.filter(item => {
                const itemCombined = getClientCombinedName(item, clientsMap);
                return selectedClients.includes(itemCombined);
            });
        } else if ((selectedGroups.length > 0 || selectedGroupReals.length > 0) && clientsMap) {
            candidateItems = candidateItems.filter(item => {
                const clientMatch = resolveClientForItem(item, clientsMap);
                const itemGrupo = (clientMatch && clientMatch['GRUPO']) ? clientMatch['GRUPO'].trim() : (item.g || item.r || 'Outros');
                const itemGrupoReal = (clientMatch && (clientMatch['GRUPO REAL'] || clientMatch['GRUPO'])) 
                    ? (clientMatch['GRUPO REAL'] || clientMatch['GRUPO']).trim() 
                    : (item.gr || item.g || item.r || 'Outros');
                if (selectedGroups.length > 0 && !selectedGroups.includes(itemGrupo)) return false;
                if (selectedGroupReals.length > 0 && !selectedGroupReals.includes(itemGrupoReal)) return false;
                return true;
            });
        }
        return candidateItems;
    }

    function renderDynamicIndCMSList(dim, query) {
        const list = document.getElementById('ind-cms-' + dim + '-list');
        if (!list) return;

        const q = (query || '').toLowerCase().trim();
        const selectedSet = indCMSSelectedSets[dim] || new Set();
        const candidateItems = getDynamicCandidateItems();

        let html = '';

        if (dim === 'ped') {
            const ordersMap = new Map();
            candidateItems.forEach(item => {
                let pedNum = (item.ped || '').toString().trim();
                let pedExt = (item.pedExt || '').toString().trim();
                const pedCli = (item.pedCli || '').toString().trim();

                if (!pedNum && item.nf) {
                    const pInfo = getPedidoInfoForNf(item.nf);
                    if (pInfo) {
                        pedNum = pInfo.ped || '';
                        pedExt = pInfo.pedExt || '';
                    }
                }
                if (!pedExt && pedNum) {
                    pedExt = getPedidoExtForPed(pedNum);
                }
                if (!pedNum && !pedExt) return;

                const primaryVal = pedNum || pedExt;
                if (!ordersMap.has(primaryVal)) {
                    ordersMap.set(primaryVal, {
                        ped: pedNum,
                        pedExt: pedExt,
                        pedCli: pedCli,
                        primaryVal: primaryVal
                    });
                } else {
                    const existing = ordersMap.get(primaryVal);
                    if (!existing.pedExt && pedExt) existing.pedExt = pedExt;
                    if (!existing.pedCli && pedCli) existing.pedCli = pedCli;
                }
            });

            if (!q) {
                if (selectedSet.size > 0) {
                    html += '<div style="font-size: 0.70rem; color: #a5b4fc; font-weight: 700; text-transform: uppercase; padding: 4px 6px; letter-spacing: 0.5px;">Selecionados (' + selectedSet.size + '):</div>';
                    selectedSet.forEach(val => {
                        const ord = ordersMap.get(val) || { ped: val, pedExt: getPedidoExtForPed(val), primaryVal: val };
                        const displayText = ord.pedExt ? ('Ped: ' + ord.ped + ' (Ext: ' + ord.pedExt + ')') : ('Ped: ' + ord.ped);
                        html += '<label class="ind-cms-option font-mono" style="background: rgba(99, 102, 241, 0.12); border-color: rgba(99, 102, 241, 0.3);">' +
                            '<input type="checkbox" value="' + escapeHTML(val) + '" checked onchange="onIndCMSCheckboxChange(\'ped\', \'' + escapeHTML(val) + '\', this.checked)">' +
                            '<span class="ind-cms-option-label" style="color: #ffffff; font-weight: 600;">' + escapeHTML(displayText) + '</span>' +
                            '</label>';
                    });
                    html += '<div style="text-align: center; padding: 1rem 0.5rem; color: var(--text-secondary); font-size: 0.75rem; border-top: 1px dashed rgba(255,255,255,0.08); margin-top: 0.35rem;">' +
                        '<i class=\'bx bx-search\' style="font-size: 1.1rem; display: block; margin-bottom: 0.2rem; opacity: 0.5;"></i>' +
                        'Digite o número do pedido acima para buscar e adicionar mais pedidos.' +
                        '</div>';
                } else {
                    html = '<div style="text-align: center; padding: 1.6rem 0.6rem; color: var(--text-secondary); font-size: 0.78rem;">' +
                        '<i class=\'bx bx-search\' style="font-size: 1.6rem; display: block; margin-bottom: 0.35rem; color: #60a5fa; opacity: 0.8;"></i>' +
                        'Digite o número do <strong>pedido interno</strong> ou <strong>externo</strong> acima para pesquisar.' +
                        '</div>';
                }
                list.innerHTML = html;
                return;
            }

            const matches = [];
            for (const ord of ordersMap.values()) {
                const p = ord.ped.toLowerCase();
                const pe = ord.pedExt.toLowerCase();
                const pc = ord.pedCli.toLowerCase();
                if (p.includes(q) || pe.includes(q) || (pc && pc.includes(q))) {
                    matches.push(ord);
                }
            }

            matches.sort((a, b) => {
                const numA = parseInt(a.ped || a.pedExt || 0, 10);
                const numB = parseInt(b.ped || b.pedExt || 0, 10);
                if (numA !== numB) return numB - numA;
                return (a.ped || a.pedExt || '').localeCompare(b.ped || b.pedExt || '');
            });

            if (matches.length === 0) {
                html = '<div style="text-align: center; padding: 1.4rem 0.5rem; color: var(--text-secondary); font-size: 0.76rem;">' +
                    '<i class=\'bx bx-info-circle\' style="font-size: 1.3rem; display: block; margin-bottom: 0.25rem; opacity: 0.5;"></i>' +
                    'Nenhum pedido encontrado para "<strong>' + escapeHTML(q) + '</strong>".' +
                    '</div>';
            } else {
                const limit = 50;
                const displayed = matches.slice(0, limit);
                displayed.forEach(ord => {
                    const isChecked = selectedSet.has(ord.primaryVal);
                    let displayText = '';
                    if (ord.ped && ord.pedExt) {
                        displayText = '<strong style="color: #f8fafc;">Ped: ' + escapeHTML(ord.ped) + '</strong> <span style="color: #818cf8; font-size: 0.74rem; margin-left: 4px;">(Ext: ' + escapeHTML(ord.pedExt) + ')</span>';
                    } else if (ord.ped) {
                        displayText = '<strong style="color: #f8fafc;">Ped: ' + escapeHTML(ord.ped) + '</strong>';
                    } else {
                        displayText = '<strong style="color: #818cf8;">Ped. Ext: ' + escapeHTML(ord.pedExt) + '</strong>';
                    }
                    html += '<label class="ind-cms-option font-mono" title="Pedido: ' + escapeHTML(ord.ped) + (ord.pedExt ? (' | Ext: ' + escapeHTML(ord.pedExt)) : '') + '">' +
                        '<input type="checkbox" value="' + escapeHTML(ord.primaryVal) + '" ' + (isChecked ? 'checked' : '') + ' onchange="onIndCMSCheckboxChange(\'ped\', \'' + escapeHTML(ord.primaryVal) + '\', this.checked)">' +
                        '<span class="ind-cms-option-label">' + displayText + '</span>' +
                        '</label>';
                });
                if (matches.length > limit) {
                    html += '<div style="text-align: center; padding: 0.45rem 0.5rem; font-size: 0.70rem; color: var(--text-secondary); border-top: 1px dashed rgba(255,255,255,0.08); margin-top: 0.25rem;">' +
                        'Exibindo os primeiros 50 de <strong>' + matches.length + '</strong> pedidos. Digite mais dígitos para refinar.' +
                        '</div>';
                }
            }
            list.innerHTML = html;
            return;
        }

        if (dim === 'nf') {
            const nfsMap = new Map();
            candidateItems.forEach(item => {
                const nfVal = (item.nf || '').toString().trim();
                if (!nfVal || !isCleanValidNf(nfVal)) return;
                if (!nfsMap.has(nfVal)) {
                    const pInfo = getPedidoInfoForNf(nfVal);
                    nfsMap.set(nfVal, {
                        nf: nfVal,
                        ped: pInfo ? pInfo.ped : (item.ped || ''),
                        pedExt: pInfo ? pInfo.pedExt : (item.pedExt || '')
                    });
                }
            });

            if (!q) {
                if (selectedSet.size > 0) {
                    html += '<div style="font-size: 0.70rem; color: #a5b4fc; font-weight: 700; text-transform: uppercase; padding: 4px 6px; letter-spacing: 0.5px;">Selecionadas (' + selectedSet.size + '):</div>';
                    selectedSet.forEach(val => {
                        const it = nfsMap.get(val) || { nf: val, ped: '', pedExt: '' };
                        const pedText = it.ped ? (' (Ped: ' + it.ped + ')') : '';
                        html += '<label class="ind-cms-option font-mono" style="background: rgba(99, 102, 241, 0.12); border-color: rgba(99, 102, 241, 0.3);">' +
                            '<input type="checkbox" value="' + escapeHTML(val) + '" checked onchange="onIndCMSCheckboxChange(\'nf\', \'' + escapeHTML(val) + '\', this.checked)">' +
                            '<span class="ind-cms-option-label" style="color: #ffffff; font-weight: 600;">NF ' + escapeHTML(val) + escapeHTML(pedText) + '</span>' +
                            '</label>';
                    });
                    html += '<div style="text-align: center; padding: 1rem 0.5rem; color: var(--text-secondary); font-size: 0.75rem; border-top: 1px dashed rgba(255,255,255,0.08); margin-top: 0.35rem;">' +
                        '<i class=\'bx bx-search\' style="font-size: 1.1rem; display: block; margin-bottom: 0.2rem; opacity: 0.5;"></i>' +
                        'Digite o número da nota fiscal acima para pesquisar mais NFs.' +
                        '</div>';
                } else {
                    html = '<div style="text-align: center; padding: 1.6rem 0.6rem; color: var(--text-secondary); font-size: 0.78rem;">' +
                        '<i class=\'bx bx-search\' style="font-size: 1.6rem; display: block; margin-bottom: 0.35rem; color: #60a5fa; opacity: 0.8;"></i>' +
                        'Digite o número da <strong>Nota Fiscal</strong> ou <strong>Pedido</strong> acima para pesquisar.' +
                        '</div>';
                }
                list.innerHTML = html;
                return;
            }

            const matches = [];
            for (const it of nfsMap.values()) {
                const nfStr = it.nf.toLowerCase();
                const pedStr = (it.ped || '').toLowerCase();
                const pedExtStr = (it.pedExt || '').toLowerCase();
                if (nfStr.includes(q) || pedStr.includes(q) || pedExtStr.includes(q)) {
                    matches.push(it);
                }
            }

            matches.sort((a, b) => b.nf.localeCompare(a.nf));

            if (matches.length === 0) {
                html = '<div style="text-align: center; padding: 1.4rem 0.5rem; color: var(--text-secondary); font-size: 0.76rem;">' +
                    '<i class=\'bx bx-info-circle\' style="font-size: 1.3rem; display: block; margin-bottom: 0.25rem; opacity: 0.5;"></i>' +
                    'Nenhuma NF encontrada para "<strong>' + escapeHTML(q) + '</strong>".' +
                    '</div>';
            } else {
                const limit = 50;
                const displayed = matches.slice(0, limit);
                displayed.forEach(it => {
                    const isChecked = selectedSet.has(it.nf);
                    const pedTag = it.ped ? (' <span style="color: #94a3b8; font-size: 0.72rem; margin-left: 4px;">(Ped: ' + escapeHTML(it.ped) + ')</span>') : '';
                    html += '<label class="ind-cms-option font-mono" title="NF ' + escapeHTML(it.nf) + (it.ped ? (' • Pedido: ' + escapeHTML(it.ped)) : '') + '">' +
                        '<input type="checkbox" value="' + escapeHTML(it.nf) + '" ' + (isChecked ? 'checked' : '') + ' onchange="onIndCMSCheckboxChange(\'nf\', \'' + escapeHTML(it.nf) + '\', this.checked)">' +
                        '<span class="ind-cms-option-label">NF ' + escapeHTML(it.nf) + pedTag + '</span>' +
                        '</label>';
                });
                if (matches.length > limit) {
                    html += '<div style="text-align: center; padding: 0.45rem 0.5rem; font-size: 0.70rem; color: var(--text-secondary); border-top: 1px dashed rgba(255,255,255,0.08); margin-top: 0.25rem;">' +
                        'Exibindo as primeiras 50 de <strong>' + matches.length + '</strong> notas. Digite mais dígitos para refinar.' +
                        '</div>';
                }
            }
            list.innerHTML = html;
            return;
        }

        if (dim === 'ref') {
            const refsMap = new Map();
            candidateItems.forEach(item => {
                const p = (item.p || '').toString().trim();
                if (!p || p === '-' || p === 'None') return;
                if (!refsMap.has(p)) {
                    refsMap.set(p, {
                        code: p,
                        desc: (item.desc || '').toString().trim()
                    });
                } else if (!refsMap.get(p).desc && item.desc) {
                    refsMap.get(p).desc = item.desc.toString().trim();
                }
            });

            if (!q) {
                if (selectedSet.size > 0) {
                    html += '<div style="font-size: 0.70rem; color: #a5b4fc; font-weight: 700; text-transform: uppercase; padding: 4px 6px; letter-spacing: 0.5px;">Selecionadas (' + selectedSet.size + '):</div>';
                    selectedSet.forEach(val => {
                        const r = refsMap.get(val) || { code: val, desc: '' };
                        html += '<label class="ind-cms-option font-mono" style="background: rgba(99, 102, 241, 0.12); border-color: rgba(99, 102, 241, 0.3);">' +
                            '<input type="checkbox" value="' + escapeHTML(val) + '" checked onchange="onIndCMSCheckboxChange(\'ref\', \'' + escapeHTML(val) + '\', this.checked)">' +
                            '<span class="ind-cms-option-label" style="display: flex; flex-direction: column; gap: 1px;">' +
                                '<span style="font-weight: 700; color: #ffffff;">' + escapeHTML(r.code) + '</span>' +
                                (r.desc ? ('<span style="font-size: 0.70rem; color: #cbd5e1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 250px;">' + escapeHTML(r.desc) + '</span>') : '') +
                            '</span>' +
                            '</label>';
                    });
                    html += '<div style="text-align: center; padding: 1rem 0.5rem; color: var(--text-secondary); font-size: 0.75rem; border-top: 1px dashed rgba(255,255,255,0.08); margin-top: 0.35rem;">' +
                        '<i class=\'bx bx-search\' style="font-size: 1.1rem; display: block; margin-bottom: 0.2rem; opacity: 0.5;"></i>' +
                        'Digite o código ou nome do produto acima para buscar e adicionar mais referências.' +
                        '</div>';
                } else {
                    html = '<div style="text-align: center; padding: 1.6rem 0.6rem; color: var(--text-secondary); font-size: 0.78rem;">' +
                        '<i class=\'bx bx-search\' style="font-size: 1.6rem; display: block; margin-bottom: 0.35rem; color: #60a5fa; opacity: 0.8;"></i>' +
                        'Digite o <strong>código da referência</strong> ou <strong>descrição</strong> acima para pesquisar.' +
                        '</div>';
                }
                list.innerHTML = html;
                return;
            }

            const matches = [];
            for (const r of refsMap.values()) {
                const codeStr = r.code.toLowerCase();
                const descStr = r.desc.toLowerCase();
                if (codeStr.includes(q) || descStr.includes(q)) {
                    matches.push(r);
                }
            }

            matches.sort((a, b) => a.code.localeCompare(b.code, 'pt-BR'));

            if (matches.length === 0) {
                html = '<div style="text-align: center; padding: 1.4rem 0.5rem; color: var(--text-secondary); font-size: 0.76rem;">' +
                    '<i class=\'bx bx-info-circle\' style="font-size: 1.3rem; display: block; margin-bottom: 0.25rem; opacity: 0.5;"></i>' +
                    'Nenhuma referência encontrada para "<strong>' + escapeHTML(q) + '</strong>".' +
                    '</div>';
            } else {
                const limit = 50;
                const displayed = matches.slice(0, limit);
                displayed.forEach(r => {
                    const isChecked = selectedSet.has(r.code);
                    const descDisplay = r.desc ? (' - ' + r.desc) : '';
                    html += '<label class="ind-cms-option font-mono" title="' + escapeHTML(r.code + descDisplay) + '">' +
                        '<input type="checkbox" value="' + escapeHTML(r.code) + '" ' + (isChecked ? 'checked' : '') + ' onchange="onIndCMSCheckboxChange(\'ref\', \'' + escapeHTML(r.code) + '\', this.checked)">' +
                        '<span class="ind-cms-option-label" style="display: flex; flex-direction: column; gap: 1px;">' +
                            '<span style="font-weight: 700; color: #f8fafc;">' + escapeHTML(r.code) + '</span>' +
                            (r.desc ? ('<span style="font-size: 0.70rem; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 250px;">' + escapeHTML(r.desc) + '</span>') : '') +
                        '</span>' +
                        '</label>';
                });
                if (matches.length > limit) {
                    html += '<div style="text-align: center; padding: 0.45rem 0.5rem; font-size: 0.70rem; color: var(--text-secondary); border-top: 1px dashed rgba(255,255,255,0.08); margin-top: 0.25rem;">' +
                        'Exibindo as primeiras 50 de <strong>' + matches.length + '</strong> referências. Digite mais letras/números para refinar.' +
                        '</div>';
                }
            }
            list.innerHTML = html;
            return;
        }
    }

    // Popula o filtro de Referências (SKU / Produto) - Sob Demanda
    function populateRefIndCMS(preserveSelection = false) {
        if (!preserveSelection) indCMSSelectedSets['ref'].clear();
        updateIndCMSLabel('ref');
        const searchInput = document.querySelector('#ind-cms-ref-dropdown .ind-cms-search-input');
        renderDynamicIndCMSList('ref', searchInput ? searchInput.value : '');
    }

    // Popula o filtro de Pedidos unindo Pedido Interno e Pedido Externo da NEW ERA - Sob Demanda
    function populatePedIndCMS(preserveSelection = false) {
        if (!preserveSelection) indCMSSelectedSets['ped'].clear();
        updateIndCMSLabel('ped');
        const searchInput = document.querySelector('#ind-cms-ped-dropdown .ind-cms-search-input');
        renderDynamicIndCMSList('ped', searchInput ? searchInput.value : '');
    }

    // Popula o filtro de Nota Fiscal - Sob Demanda
    function populateNfIndCMS(preserveSelection = false) {
        if (!preserveSelection) indCMSSelectedSets['nf'].clear();
        const nfFilterTitle = document.getElementById('ind-filter-nf-label-title');
        if (nfFilterTitle) {
            nfFilterTitle.innerHTML = "<i class='bx bx-receipt'></i> Nota Fiscal";
        }
        const nfSearchInput = document.querySelector('#ind-cms-nf-dropdown .ind-cms-search-input');
        if (nfSearchInput) {
            nfSearchInput.placeholder = 'Pesquisar número de NF ou pedido...';
        }
        updateIndCMSLabel('nf');
        const searchInput = document.querySelector('#ind-cms-nf-dropdown .ind-cms-search-input');
        renderDynamicIndCMSList('nf', searchInput ? searchInput.value : '');
    }


        window.renderIndicatorsView = function() {
        if (!isIndicatorsModuleInitialized || !billingMasterData || billingMasterData.length === 0) {
            window.initIndicatorsModule();
        }
        applyIndicatorsFilter();
    };

    // Mudança de Data Personalizada
    window.onIndicatorsCustomDateChange = function() {
        applyIndicatorsFilter();
    };

    // Limpar filtros (restaura para o padrão)
    window.clearIndicatorsFilter = function() {
        const startInput = document.getElementById('filter-ind-start-date');
        const endInput = document.getElementById('filter-ind-end-date');
        const def = getDefaultPeriod();
        if (startInput) startInput.value = def.start;
        if (endInput) endInput.value = def.end;

        // Reset Marca: NEW ERA checked
        const brandList = document.getElementById('ind-cms-brand-list');
        if (brandList) {
            brandList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                cb.checked = (cb.value === 'NEW ERA');
            });
            updateIndCMSLabel('brand');
        }

        // Reset Ano: curYear checked
        const yearList = document.getElementById('ind-cms-year-list');
        if (yearList) {
            yearList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                cb.checked = (cb.value === def.curYear);
            });
            updateIndCMSLabel('year');
        }

        // Reset Semestre: marca o semestre vigente
        const semList = document.getElementById('ind-cms-semester-list');
        if (semList) {
            semList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                cb.checked = (cb.value === def.curSemester);
            });
            updateIndCMSLabel('semester');
        }

        // Reset demais multi-selects para todos desmarcados (significa TODOS)
        ['client', 'group', 'group-real', 'class', 'ref', 'ped', 'nf'].forEach(dim => {
            const list = document.getElementById(`ind-cms-${dim}-list`);
            if (list) {
                list.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                    cb.checked = false;
                });
                updateIndCMSLabel(dim);
            }
        });

        // Reset dos sets de seleção on-demand (ped, nf, ref)
        if (typeof indCMSSelectedSets !== 'undefined' && indCMSSelectedSets) {
            Object.keys(indCMSSelectedSets).forEach(k => {
                if (indCMSSelectedSets[k]) indCMSSelectedSets[k].clear();
            });
        }

        populateRefIndCMS(false);
        populatePedIndCMS(false);
        populateNfIndCMS(false);
        applyIndicatorsFilter();
    };

    // Obtém a lista atualizada de clientes (window -> localStorage -> INITIAL_CLIENTS_DATA)
    function getActiveClientsList() {
        if (window.clientsMasterData && Array.isArray(window.clientsMasterData) && window.clientsMasterData.length > 0) {
            return window.clientsMasterData;
        }
        try {
            const saved = localStorage.getItem('empresa_clients_custom_data');
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    window.clientsMasterData = parsed;
                    return parsed;
                }
            }
        } catch (e) {
            console.error('Erro ao ler clientes do localStorage no módulo de indicadores:', e);
        }
        return window.INITIAL_CLIENTS_DATA || [];
    }

    // Cria mapa de clientes para cruzamento
    function buildClientsMap() {
        const map = new Map();
        const baseClients = getActiveClientsList();

        baseClients.forEach(c => {
            const rawCnpj = (c['CNPJ'] || '').toString();
            const cleanC = cleanDigits(rawCnpj);
            if (cleanC) {
                map.set(cleanC, c);
                map.set(cleanC.padStart(14, '0'), c);
            }
            const neCod = (c['NEW ERA'] || c['CODIGO NEW ERA'] || '').toString().trim();
            if (neCod && neCod !== '-' && neCod !== 'None') {
                map.set(`NE_${neCod}`, c);
                const cleanNe = cleanDigits(neCod);
                if (cleanNe) map.set(`NE_${cleanNe}`, c);
            }
            const arezzoCod = (c['VANS'] || c['CODIGO AREZZO'] || '').toString().trim();
            if (arezzoCod && arezzoCod !== '-' && arezzoCod !== 'None') {
                map.set(`AR_${arezzoCod}`, c);
                const cleanAr = cleanDigits(arezzoCod);
                if (cleanAr) map.set(`AR_${cleanAr}`, c);
            }
            const fant = (c['FANTASIA'] || c['NOME FANTASIA'] || '').toString().trim().toUpperCase();
            if (fant) {
                map.set(`FANT_${fant}`, c);
            }
            const razao = (c['RAZAO SOCIAL'] || c['RAZÃO SOCIAL'] || '').toString().trim().toUpperCase();
            if (razao) {
                map.set(`RAZAO_${razao}`, c);
            }
        });
        return map;
    }

    function resolveClientForItem(item, clientsMap) {
        if (!clientsMap) return null;
        if (item.c) {
            const cleanC = cleanDigits(item.c);
            if (cleanC) {
                if (clientsMap.has(cleanC)) return clientsMap.get(cleanC);
                if (clientsMap.has(cleanC.padStart(14, '0'))) return clientsMap.get(cleanC.padStart(14, '0'));
            }
        }
        if (item.cli) {
            const cliStr = item.cli.toString().trim();
            if (clientsMap.has(`NE_${cliStr}`)) return clientsMap.get(`NE_${cliStr}`);
            const cleanCli = cleanDigits(cliStr);
            if (cleanCli && clientsMap.has(`NE_${cleanCli}`)) return clientsMap.get(`NE_${cleanCli}`);
        }
        const fantUpper = (item.f || '').trim().toUpperCase();
        if (fantUpper && clientsMap.has(`FANT_${fantUpper}`)) return clientsMap.get(`FANT_${fantUpper}`);
        const razaoUpper = (item.z || '').trim().toUpperCase();
        if (razaoUpper && clientsMap.has(`RAZAO_${razaoUpper}`)) return clientsMap.get(`RAZAO_${razaoUpper}`);
        return null;
    }

    // Aplicação dos Filtros e Atualização Completa da Tela
    window.applyIndicatorsFilter = function() {
        const isComp = (currentDatasetType === 'comparison');
        const indChartsSec = document.getElementById('indicators-charts-section');
        const indRankSec = document.getElementById('indicators-rankings-section');
        const indAuditSec = document.getElementById('indicators-audit-section');
        const compChartsSec = document.getElementById('comparison-charts-section');
        const compTablesSec = document.getElementById('comparison-tables-section');
        const compAgingSec = document.getElementById('comparison-aging-section');
        const compProdSec = document.getElementById('comparison-products-section');

        if (indChartsSec) indChartsSec.style.display = isComp ? 'none' : 'grid';
        if (compChartsSec) compChartsSec.style.display = isComp ? 'grid' : 'none';
        if (indRankSec) indRankSec.style.display = 'block';
        if (compTablesSec) compTablesSec.style.display = 'block';
        if (compAgingSec) compAgingSec.style.display = 'block';
        if (compProdSec) compProdSec.style.display = isComp ? 'block' : 'none';
        if (indAuditSec) indAuditSec.style.display = 'block';
        const selectedBrands = getIndCMSSelectedValues('brand');
        const selectedYears = getIndCMSSelectedValues('year');
        const selectedSemesters = getIndCMSSelectedValues('semester');
        const selectedClients = getIndCMSSelectedValues('client');
        const selectedGroups = getIndCMSSelectedValues('group');
        const selectedGroupReals = getIndCMSSelectedValues('group-real');
        const selectedClasses = getIndCMSSelectedValues('class');
        const selectedRefs = getIndCMSSelectedValues('ref');
        const selectedPeds = getIndCMSSelectedValues('ped');
        const selectedNFs = getIndCMSSelectedValues('nf');
        const startDateVal = document.getElementById('filter-ind-start-date')?.value || '';
        const endDateVal = document.getElementById('filter-ind-end-date')?.value || '';

        const startObj = startDateVal ? new Date(`${startDateVal}T00:00:00`) : null;
        const endObj = endDateVal ? new Date(`${endDateVal}T23:59:59`) : null;

        const clientsMap = buildClientsMap();

        function runItemFilter(item) {
            // Valor Total (usa exclusivamente item.v / item.vg — nunca Valor Net)
            item.v = (item.v !== undefined && item.v !== null) ? item.v : (item.vg || 0);

            const dObj = parseDateBR(item.d);
            if (dObj) {
                const itemYear = dObj.getFullYear().toString();
                const itemMonth = dObj.getMonth() + 1;
                const itemSemester = itemMonth <= 6 ? '1' : '2';

                if (startObj && dObj < startObj) return false;
                if (endObj && dObj > endObj) return false;

                if (selectedYears.length > 0 && !selectedYears.includes(itemYear)) return false;
                if (selectedSemesters.length > 0 && !selectedSemesters.includes(itemSemester)) return false;
            } else if (selectedYears.length > 0 || startDateVal || endDateVal) {
                return false;
            }

            if (selectedBrands.length > 0 && !selectedBrands.includes('NEW ERA')) return false;

            const clientMatch = resolveClientForItem(item, clientsMap);
            const itemCombined = getClientCombinedName(item, clientsMap);

            if (selectedClients.length > 0 && !selectedClients.includes(itemCombined)) return false;

            const itemGrupo = (clientMatch && clientMatch['GRUPO']) ? clientMatch['GRUPO'].trim() : (item.g || item.r || 'Outros');
            if (selectedGroups.length > 0 && !selectedGroups.includes(itemGrupo)) return false;

            const itemGrupoReal = (clientMatch && (clientMatch['GRUPO REAL'] || clientMatch['GRUPO'])) 
                ? (clientMatch['GRUPO REAL'] || clientMatch['GRUPO']).trim() 
                : (item.gr || item.g || item.r || 'Outros');
            if (selectedGroupReals.length > 0 && !selectedGroupReals.includes(itemGrupoReal)) return false;

            const itemClass = (item.cl || 'Outros').trim();
            if (selectedClasses.length > 0 && !selectedClasses.includes(itemClass)) return false;

            const itemRef = (item.p || '').toString().trim();
            if (selectedRefs.length > 0 && !selectedRefs.includes(itemRef)) return false;

            if (selectedPeds.length > 0) {
                let itemPed = (item.ped || '').toString().trim();
                let itemPedExt = (item.pedExt || '').toString().trim();

                if (!itemPed && item.nf) {
                    const pInfo = getPedidoInfoForNf(item.nf);
                    if (pInfo) {
                        itemPed = pInfo.ped || '';
                        itemPedExt = pInfo.pedExt || '';
                    }
                }
                if (itemPed && !itemPedExt) {
                    itemPedExt = getPedidoExtForPed(itemPed);
                }

                const matchesPed = selectedPeds.some(sel => {
                    if (!sel) return false;
                    const cleanSel = sel.toString().trim();
                    if (itemPed && (cleanSel === itemPed || cleanSel.replace(/^0+/, '') === itemPed.replace(/^0+/, ''))) return true;
                    if (itemPedExt && (cleanSel === itemPedExt || cleanSel.replace(/^0+/, '') === itemPedExt.replace(/^0+/, ''))) return true;
                    return false;
                });
                if (!matchesPed) return false;
            }

            const itemNf = (item.nf || '').trim();
            if (selectedNFs.length > 0 && !selectedNFs.includes(itemNf)) return false;

            return true;
        }

        const subtitleEl = document.getElementById('indicators-subtitle');

        // SEMPRE filtra ambos os datasets para que o Confronto de Lojas e Recorrência reflitam os filtros em QUALQUER modo
        const rawBilling = getBillingData();
        const rawExtrato = getExtratoData();
        const bFiltered = rawBilling.filter(runItemFilter);
        const eFiltered = rawExtrato.filter(runItemFilter);

        lastCompFilteredBilling = bFiltered;
        lastCompFilteredExtrato = eFiltered;

        // Atualizar Confronto de Lojas e Análise de Recorrência/Aging imediatamente
        renderComparisonConfrontation(bFiltered, eFiltered, clientsMap);
        renderComparisonAgingSection(bFiltered, eFiltered, clientsMap);

        if (currentDatasetType === 'comparison') {
            billingFilteredData = [...bFiltered, ...eFiltered];

            if (subtitleEl) {
                subtitleEl.innerHTML = `Saldo X Faturamento &mdash; NEW ERA &nbsp;&bull;&nbsp; Atualizado em: ${latestReportDate}`;
            }

            updateComparisonKpis(bFiltered, eFiltered, clientsMap);
            renderComparisonCharts(bFiltered, eFiltered, clientsMap);
            renderRankings(billingFilteredData, clientsMap);
            renderAuditSection(billingFilteredData, clientsMap);
        } else {
            if (currentDatasetType === 'billing') {
                billingFilteredData = bFiltered;
                if (subtitleEl) {
                    subtitleEl.innerHTML = `Faturamento (Valor Total) &mdash; NEW ERA &nbsp;&bull;&nbsp; Atualizado em: ${latestReportDate}`;
                }
            } else {
                billingFilteredData = eFiltered;
                if (subtitleEl) {
                    subtitleEl.innerHTML = `Saldo de Pedidos a Entregar &mdash; NEW ERA &nbsp;&bull;&nbsp; Base: <strong>Data Entrega</strong> &nbsp;&bull;&nbsp; Atualizado em: ${latestReportDate}`;
                }
            }

            // Atualizar todas as seções do dashboard no modo padrão
            updateKpiCards(billingFilteredData, clientsMap);
            renderCharts(billingFilteredData, clientsMap);
            renderRankings(billingFilteredData, clientsMap);
            renderAuditSection(billingFilteredData, clientsMap);
        }

        window.applyKpiCardsOrder();
        setupKpiCardsDragAndDrop();
        window.switchIndicatorsSubTab();
    };

    // --------------------------------------------------------------------------
    // 1. CARDS DE INDICADORES (KPIS)
    // --------------------------------------------------------------------------
    function adjustKpiTextFit() {
        const kpiValues = document.querySelectorAll('.indicators-kpis-grid .kpi-value');
        kpiValues.forEach(el => {
            const len = (el.textContent || '').trim().length;
            if (len >= 16) {
                el.classList.add('kpi-val-extra-long');
                el.classList.remove('kpi-val-long');
            } else if (len >= 13) {
                el.classList.add('kpi-val-long');
                el.classList.remove('kpi-val-extra-long');
            } else {
                el.classList.remove('kpi-val-long', 'kpi-val-extra-long');
            }
        });
    }

    function hasActiveClientSelection() {
        const selectedClients = getIndCMSSelectedValues('client');
        const selectedGroups = getIndCMSSelectedValues('group');
        const selectedGroupReals = getIndCMSSelectedValues('group-real');
        const selectedPeds = getIndCMSSelectedValues('ped');
        const selectedNFs = getIndCMSSelectedValues('nf');
        return (selectedClients.length > 0 || selectedGroups.length > 0 || selectedGroupReals.length > 0 || selectedPeds.length > 0 || selectedNFs.length > 0);
    }

    function computeCommercialConditions(items, clientsMap) {
        const clientMapTerms = new Map();
        const cMap = clientsMap || buildClientsMap();

        (items || []).forEach(it => {
            const cMatch = resolveClientForItem(it, cMap);
            const rawCnpj = it.c || (cMatch && cMatch['CNPJ']) || '';
            const cleanC = cleanDigits(rawCnpj);
            const cKey = cleanC || (it.cli ? `CLI_${it.cli}` : (it.f || 'GERAL'));
            const cFantasia = (cMatch && (cMatch['FANTASIA'] || cMatch['NOME FANTASIA'])) || it.f || cKey;
            const cRazao = (cMatch && (cMatch['RAZAO SOCIAL'] || cMatch['RAZÃO SOCIAL'])) || it.z || '';
            const cCidade = (cMatch && (cMatch['CIDADE'] || cMatch['MUNICÍPIO'])) || it.cid || '';
            const cGrupo = (cMatch && cMatch['GRUPO']) || it.g || it.r || '';

            if (!clientMapTerms.has(cKey)) {
                clientMapTerms.set(cKey, {
                    key: cKey,
                    cnpjClean: cleanC,
                    cnpjFormatted: cleanC ? formatCNPJMask(cleanC.padStart(14, '0')) : (it.cli ? `Cód ${it.cli}` : '-'),
                    fantasia: cFantasia,
                    razao: cRazao,
                    cidade: cCidade,
                    grupo: cGrupo,
                    clientName: cFantasia || cRazao || cKey,
                    prazos: new Set(),
                    discountSum: 0,
                    discountCount: 0,
                    totalItems: 0,
                    totalValue: 0
                });
            }
            const entry = clientMapTerms.get(cKey);
            entry.totalItems++;
            entry.totalValue += (it.v || 0);

            const p = (it.prazo || '').toString().trim();
            if (p && p !== '-' && p !== '0') {
                entry.prazos.add(p);
            }
            const d = parseFloat(it.desconto || 0);
            if (d > 0) {
                entry.discountSum += d;
                entry.discountCount++;
            }
        });

        let totalDiscountSum = 0;
        let totalDiscountCount = 0;
        const allStoreAvgs = [];

        const clientTermsList = Array.from(clientMapTerms.values()).map(entry => {
            const prazosArr = Array.from(entry.prazos).sort();
            const prazoLabel = prazosArr.length > 0 ? prazosArr.join(' / ') : '-';
            let avgDesc = 0;
            let discountLabel = '0%';
            if (entry.discountCount > 0) {
                avgDesc = entry.discountSum / entry.discountCount;
                discountLabel = `${avgDesc.toFixed(2).replace('.', ',')}%`;
                totalDiscountSum += entry.discountSum;
                totalDiscountCount += entry.discountCount;
                allStoreAvgs.push(avgDesc);
            }
            return {
                ...entry,
                prazoLabel,
                avgDesc,
                discountLabel
            };
        });

        // Ordenar lojas alfabeticamente por Fantasia
        clientTermsList.sort((a, b) => (a.fantasia || a.clientName).localeCompare(b.fantasia || b.clientName, 'pt-BR'));

        // Prazos únicos cadastrados entre as lojas
        const uniquePrazos = Array.from(new Set(
            clientTermsList.map(c => c.prazoLabel).filter(p => p && p !== '-' && p !== '0')
        ));

        // Desconto médio geral e range (mínimo e máximo)
        let overallAvgDiscount = 0;
        let minDiscount = 0;
        let maxDiscount = 0;
        if (allStoreAvgs.length > 0) {
            overallAvgDiscount = totalDiscountCount > 0 
                ? (totalDiscountSum / totalDiscountCount) 
                : (allStoreAvgs.reduce((a, b) => a + b, 0) / allStoreAvgs.length);
            minDiscount = Math.min(...allStoreAvgs);
            maxDiscount = Math.max(...allStoreAvgs);
        }

        return {
            clientTermsList,
            uniquePrazos,
            overallAvgDiscount,
            minDiscount,
            maxDiscount,
            totalStores: clientTermsList.length
        };
    }

    function renderCommercialKpiCard(items, clientsMap) {
        const cardComm = document.getElementById('kpi-card-commercial');
        if (!cardComm) return;
        cardComm.style.display = 'block';

        const elCommVal = document.getElementById('kpi-commercial-val');
        const elCommSub = document.getElementById('kpi-commercial-sub');
        const elCommFoot = document.getElementById('kpi-commercial-footer');

        if (!hasActiveClientSelection()) {
            if (elCommVal) elCommVal.textContent = '—';
            if (elCommSub) elCommSub.style.display = 'none';
            if (elCommFoot) elCommFoot.innerHTML = 'selecione um cliente nos filtros';
            window.currentCommercialTermsData = null;
            return;
        }

        const data = computeCommercialConditions(items, clientsMap);
        window.currentCommercialTermsData = data;
        const { clientTermsList, uniquePrazos, overallAvgDiscount, minDiscount, maxDiscount, totalStores } = data;

        if (totalStores === 0) {
            if (elCommVal) elCommVal.textContent = '—';
            if (elCommSub) elCommSub.style.display = 'none';
            if (elCommFoot) elCommFoot.innerHTML = 'sem condição comercial na carteira';
            return;
        }

        const formatPct = val => `${val.toFixed(2).replace('.', ',')}%`;

        if (totalStores === 1) {
            const single = clientTermsList[0];
            if (elCommVal) {
                elCommVal.textContent = single.prazoLabel || '—';
                elCommVal.title = `Prazo cadastrado: ${single.prazoLabel || 'Não informado'}`;
            }
            if (elCommSub) {
                elCommSub.innerHTML = `<i class='bx bx-purchase-tag'></i> Desc: <strong>${single.discountLabel}</strong>`;
                elCommSub.style.display = 'inline-flex';
                elCommSub.title = `Desconto cadastrado: ${single.discountLabel}`;
            }
            if (elCommFoot) {
                elCommFoot.innerHTML = `<span style="display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHTML(single.clientName)} (${escapeHTML(single.cnpjFormatted)})">${escapeHTML(single.clientName)}</span>`;
            }
        } else {
            // MULTI-LOJAS / GRUPO (ex: SUNPEAK com 5 lojas)
            // 1. VALOR PRINCIPAL (PRAZO UNIFICADO E DEDUPLICADO)
            if (elCommVal) {
                if (uniquePrazos.length === 0) {
                    elCommVal.textContent = '—';
                    elCommVal.title = 'Nenhum prazo cadastrado nas lojas do grupo';
                } else if (uniquePrazos.length === 1) {
                    // Todas as lojas compartilham o mesmo prazo! Ex: 35/63/91
                    elCommVal.textContent = uniquePrazos[0];
                    elCommVal.title = `Prazo padrão do grupo (${totalStores} lojas): ${uniquePrazos[0]}`;
                } else if (uniquePrazos.length === 2) {
                    elCommVal.textContent = uniquePrazos.join(' | ');
                    elCommVal.title = `Prazos no grupo: ${uniquePrazos.join(', ')}`;
                } else {
                    elCommVal.textContent = `Múltiplos (${uniquePrazos.length})`;
                    elCommVal.title = `Prazos no grupo (${uniquePrazos.length} variações): ${uniquePrazos.join(', ')}`;
                }
            }

            // 2. SUB-BADGE (DESCONTO MÉDIO COMPACTO - SEM TRANSBORDAR)
            if (elCommSub) {
                if (overallAvgDiscount > 0) {
                    if (Math.abs(maxDiscount - minDiscount) < 0.01) {
                        elCommSub.innerHTML = `<i class='bx bx-purchase-tag'></i> Desc: <strong>${formatPct(overallAvgDiscount)}</strong>`;
                        elCommSub.title = `Desconto idêntico em todas as lojas: ${formatPct(overallAvgDiscount)}`;
                    } else {
                        elCommSub.innerHTML = `<i class='bx bx-purchase-tag'></i> Média: <strong>${formatPct(overallAvgDiscount)}</strong>`;
                        elCommSub.title = `Desconto Médio: ${formatPct(overallAvgDiscount)} | Variação entre as ${totalStores} lojas: ${formatPct(minDiscount)} a ${formatPct(maxDiscount)}`;
                    }
                    elCommSub.style.display = 'inline-flex';
                } else {
                    elCommSub.innerHTML = `<i class='bx bx-purchase-tag'></i> Sem desconto`;
                    elCommSub.title = 'Sem desconto cadastrado nas lojas do grupo';
                    elCommSub.style.display = 'inline-flex';
                }
            }

            // 3. RODAPÉ (BOTÃO COMPACTO E ELEGANTE DE DETALHAMENTO DE LOJAS DO GRUPO)
            if (elCommFoot) {
                elCommFoot.innerHTML = `
                    <button type="button" class="kpi-comm-group-btn" onclick="window.openCommercialTermsModal()" title="Clique para ver a condição comercial detalhada de cada uma das ${totalStores} lojas">
                        <i class='bx bx-store-alt'></i>
                        <span>${totalStores} lojas &bull; Ver detalhes</span>
                        <i class='bx bx-chevron-right'></i>
                    </button>
                `;
            }
        }
    }

    // Modal de Condições Comerciais por Loja / CNPJ
    window.openCommercialTermsModal = function() {
        const modal = document.getElementById('modal-commercial-terms');
        if (!modal) return;

        const data = window.currentCommercialTermsData;
        if (!data || !data.clientTermsList || data.clientTermsList.length === 0) return;

        const formatPct = val => `${val.toFixed(2).replace('.', ',')}%`;

        const subEl = document.getElementById('modal-comm-terms-subtitle');
        if (subEl) {
            subEl.textContent = `Detalhamento de prazo e desconto cadastrados por CNPJ (${data.totalStores} lojas encontradas)`;
        }

        const sumEl = document.getElementById('modal-comm-terms-summary');
        if (sumEl) {
            const prazoSummary = data.uniquePrazos.length === 1 
                ? data.uniquePrazos[0] 
                : (data.uniquePrazos.length > 0 ? data.uniquePrazos.join(' | ') : 'Não informado');
            
            const descSummary = data.overallAvgDiscount > 0
                ? (Math.abs(data.maxDiscount - data.minDiscount) < 0.01 
                    ? formatPct(data.overallAvgDiscount) 
                    : `${formatPct(data.overallAvgDiscount)} (${formatPct(data.minDiscount)} ~ ${formatPct(data.maxDiscount)})`)
                : '0,00%';

            sumEl.innerHTML = `
                <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 10px 14px;">
                    <span style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; font-weight: 700;">Prazo do Grupo</span>
                    <div style="font-size: 1.15rem; font-weight: 700; color: #a5b4fc; font-family: monospace; margin-top: 2px;">${escapeHTML(prazoSummary)}</div>
                </div>
                <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 10px 14px;">
                    <span style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; font-weight: 700;">Desconto Médio</span>
                    <div style="font-size: 1.15rem; font-weight: 700; color: #34d399; margin-top: 2px;">${escapeHTML(descSummary)}</div>
                </div>
                <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 10px 14px;">
                    <span style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; font-weight: 700;">Lojas Analisadas</span>
                    <div style="font-size: 1.15rem; font-weight: 700; color: #f8fafc; margin-top: 2px;">${data.totalStores}</div>
                </div>
            `;
        }

        const tbody = document.getElementById('modal-comm-terms-tbody');
        if (tbody) {
            tbody.innerHTML = data.clientTermsList.map(c => `
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.04);">
                    <td style="padding: 9px 12px; font-weight: 600; color: #f8fafc;">
                        <div>${escapeHTML(c.fantasia || c.clientName)}</div>
                        ${c.cidade ? `<span style="font-size: 0.72rem; color: var(--text-secondary); font-weight: normal;">${escapeHTML(c.cidade)}</span>` : ''}
                    </td>
                    <td style="padding: 9px 12px; color: #cbd5e1; font-size: 0.78rem;">
                        <div style="color: #94a3b8;">${escapeHTML(c.razao || '-')}</div>
                        <div style="font-family: monospace; color: #64748b; font-size: 0.75rem;">${escapeHTML(c.cnpjFormatted)}</div>
                    </td>
                    <td style="padding: 9px 12px; text-align: center;">
                        <span class="badge font-mono" style="background: rgba(99, 102, 241, 0.15); color: #c7d2fe; padding: 3px 8px; border-radius: 4px; font-size: 0.8rem; font-weight: 600;">
                            ${escapeHTML(c.prazoLabel)}
                        </span>
                    </td>
                    <td style="padding: 9px 12px; text-align: right; font-weight: 600; color: #34d399;">
                        ${escapeHTML(c.discountLabel)}
                    </td>
                    <td style="padding: 9px 12px; text-align: right; color: var(--text-secondary); font-size: 0.78rem;">
                        ${c.totalItems}
                    </td>
                </tr>
            `).join('');
        }

        modal.classList.remove('hidden');
    };

    window.closeCommercialTermsModal = function() {
        const modal = document.getElementById('modal-commercial-terms');
        if (modal) {
            modal.classList.add('hidden');
        }
    };

    function updateKpiCards(data, clientsMap) {
        let totalRevenue = 0;
        let totalPieces = 0;
        let totalOrders = 0;
        let totalCanceladoVal = 0;
        let totalCanceladoPcs = 0;
        let totalEmbaladoVal = 0;
        let totalEmbaladoPcs = 0;
        const activeClientsSet = new Set();
        const activeGroupsSet = new Set();
        const dailyRevenueMap = {};
        const dailyPiecesMap = {};
        const monthlyRevenueMap = {};
        const monthlyPiecesMap = {};

        data.forEach(item => {
            const v = item.v || 0;
            const q = item.q || 0;
            totalRevenue += v;
            totalPieces += q;
            totalOrders += 1;
            totalCanceladoVal += (item.vc || 0);
            totalCanceladoPcs += (item.qc || 0);
            totalEmbaladoVal += (item.ve || 0);
            totalEmbaladoPcs += (item.qe || 0);

            const clientMatch = resolveClientForItem(item, clientsMap);
            const rawClientCnpj = item.c || (clientMatch && clientMatch['CNPJ']) || '';
            const cleanClientC = cleanDigits(rawClientCnpj);
            const clientKey = cleanClientC ? cleanClientC.padStart(14, '0') : (item.cli ? `CLI_${item.cli}` : item.f);
            if (clientKey) {
                activeClientsSet.add(clientKey);
            }

            // Determinar grupo
            const grupoReal = (clientMatch && (clientMatch['GRUPO REAL'] || clientMatch['GRUPO'])) 
                ? (clientMatch['GRUPO REAL'] || clientMatch['GRUPO']).trim() 
                : (item.gr || item.g || item.r || 'Outros');
            if (grupoReal) activeGroupsSet.add(grupoReal);

            // Mapeamento diário e mensal
            const dObj = parseDateBR(item.d);
            if (dObj) {
                const dayKey = formatDateISO(dObj);
                dailyRevenueMap[dayKey] = (dailyRevenueMap[dayKey] || 0) + v;
                dailyPiecesMap[dayKey] = (dailyPiecesMap[dayKey] || 0) + q;

                const mKey = `${dObj.getFullYear()}-${(dObj.getMonth()+1).toString().padStart(2, '0')}`;
                monthlyRevenueMap[mKey] = (monthlyRevenueMap[mKey] || 0) + v;
                monthlyPiecesMap[mKey] = (monthlyPiecesMap[mKey] || 0) + q;
            }
        });

        const isExtrato = (currentDatasetType === 'extrato');
        const isPiecesOnly = (currentKpiDisplayMode === 'pieces');
        const isBoth = (currentKpiDisplayMode === 'both');

        // Contagem de pedidos únicos (número de pedidos na carteira)
        const uniqueOrdersSet = new Set();
        data.forEach(item => {
            if (item.nf) uniqueOrdersSet.add(item.nf);
        });
        const uniqueOrdersCount = uniqueOrdersSet.size || totalOrders;

        // Alternar visibilidade dos cards conforme o modo (Extrato/Booking vs Faturamento)
        const cardMonth = document.getElementById('kpi-card-month');
        const cardDay = document.getElementById('kpi-card-day');
        const cardPieces = document.getElementById('kpi-card-pieces');
        const cardOrders = document.getElementById('kpi-card-orders');

        if (cardMonth) cardMonth.style.display = isExtrato ? 'none' : '';
        if (cardDay) cardDay.style.display = isExtrato ? 'none' : '';
        if (cardPieces) {
            cardPieces.style.display = isExtrato ? '' : 'none';
            cardPieces.classList.remove('highlight-emerald', 'highlight-accent');
            cardPieces.classList.add('highlight-blue');
        }
        const cardTotKpi = document.getElementById('kpi-card-total');
        if (cardTotKpi) {
            if (isExtrato) {
                cardTotKpi.classList.remove('highlight-emerald', 'highlight-accent');
                cardTotKpi.classList.add('highlight-blue');
            } else {
                cardTotKpi.classList.remove('highlight-blue', 'highlight-accent');
                cardTotKpi.classList.add('highlight-emerald');
            }
        }
        if (cardOrders) cardOrders.style.display = isExtrato ? '' : 'none';

        // KPI 1: Booking Total / Faturamento Total
        const elTotalTitle = document.getElementById('kpi-total-title');
        const elTotalRev = document.getElementById('kpi-total-revenue');
        const elTotalSub = document.getElementById('kpi-total-sub');
        const elTotalOrders = document.getElementById('kpi-total-orders');

        if (elTotalTitle) {
            if (isExtrato) {
                elTotalTitle.textContent = isPiecesOnly ? 'Peças em Booking' : 'Booking Total';
            } else {
                elTotalTitle.textContent = isPiecesOnly ? 'Peças Faturadas' : 'Faturamento Total';
            }
        }
        if (elTotalRev) {
            elTotalRev.textContent = isPiecesOnly 
                ? `${numberFormatter.format(totalPieces)} pçs` 
                : formatBRL(totalRevenue);
        }
        if (elTotalSub) {
            if (isBoth) {
                elTotalSub.innerHTML = `<i class='bx bx-package'></i> ${numberFormatter.format(totalPieces)} pçs`;
                elTotalSub.style.display = 'inline-flex';
            } else {
                elTotalSub.style.display = 'none';
            }
        }
        if (elTotalOrders) {
            elTotalOrders.textContent = isExtrato
                ? `${numberFormatter.format(totalOrders)} itens em carteira`
                : `${numberFormatter.format(totalOrders)} lançamentos / notas`;
        }

        // Cards de Booking: A Entregar (Carteira) e Total Planejado
        const elPiecesTitle = document.getElementById('kpi-pieces-title');
        const elPiecesVal = document.getElementById('kpi-total-pieces-val');
        const elPiecesSub = document.getElementById('kpi-pieces-sub');
        const elPiecesFoot = document.getElementById('kpi-pieces-footer');
        if (elPiecesTitle) {
            elPiecesTitle.textContent = isPiecesOnly ? 'A Entregar (Peças)' : 'A Entregar (Carteira)';
        }
        if (elPiecesVal) {
            elPiecesVal.textContent = isPiecesOnly
                ? `${numberFormatter.format(totalPieces)} pçs`
                : formatBRL(totalRevenue);
        }
        if (elPiecesSub) {
            if (isBoth) {
                elPiecesSub.innerHTML = `<i class='bx bx-package'></i> ${numberFormatter.format(totalPieces)} pçs`;
                elPiecesSub.style.display = 'inline-flex';
            } else {
                elPiecesSub.style.display = 'none';
            }
        }
        if (elPiecesFoot) {
            elPiecesFoot.textContent = `${numberFormatter.format(totalPieces)} peças programadas`;
        }
        const elOrdersTitle = document.getElementById('kpi-orders-title');
        const elOrdersVal = document.getElementById('kpi-unique-orders-val');
        const elOrdersSub = document.getElementById('kpi-orders-sub');
        const elOrdersFoot = document.getElementById('kpi-orders-footer');

        const totalPlanejadoVal = isExtrato ? (totalRevenue + totalCanceladoVal) : totalRevenue;
        const totalPlanejadoPcs = isExtrato ? (totalPieces + totalCanceladoPcs) : totalPieces;

        if (elOrdersTitle) {
            elOrdersTitle.textContent = isExtrato ? (isPiecesOnly ? 'Total Planejado (Peças)' : 'Total Planejado') : 'Notas Fiscais';
        }
        if (elOrdersVal) {
            elOrdersVal.textContent = isExtrato
                ? (isPiecesOnly ? `${numberFormatter.format(totalPlanejadoPcs)} pçs` : formatBRL(totalPlanejadoVal))
                : numberFormatter.format(uniqueOrdersCount);
        }
        if (elOrdersSub) {
            if (isExtrato && isBoth) {
                elOrdersSub.innerHTML = `<i class='bx bx-package'></i> ${numberFormatter.format(totalPlanejadoPcs)} pçs`;
                elOrdersSub.style.display = 'inline-flex';
            } else {
                elOrdersSub.style.display = 'none';
            }
        }
        if (elOrdersFoot) {
            elOrdersFoot.textContent = isExtrato
                ? `${numberFormatter.format(uniqueOrdersCount)} pedidos programados`
                : `${numberFormatter.format(uniqueOrdersCount)} notas emitidas`;
        }

        // Se estiver em modo Faturamento, atualiza os KPIs mensais e diários
        if (!isExtrato) {
            // KPI 2: Mês Atual / Último Mês
            const now = new Date();
            const currentMonthKey = `${now.getFullYear()}-${(now.getMonth()+1).toString().padStart(2, '0')}`;
            let monthRevenue = monthlyRevenueMap[currentMonthKey] || 0;
            let monthPieces = monthlyPiecesMap[currentMonthKey] || 0;
            let monthTitle = isPiecesOnly ? 'Peças no Mês' : 'Faturamento no Mês';
            let monthCaption = 'Mês atual';

            if (monthRevenue === 0 && Object.keys(monthlyRevenueMap).length > 0) {
                const sortedMonths = Object.keys(monthlyRevenueMap).sort().reverse();
                const lastMKey = sortedMonths[0];
                monthRevenue = monthlyRevenueMap[lastMKey] || 0;
                monthPieces = monthlyPiecesMap[lastMKey] || 0;
                const [y, m] = lastMKey.split('-');
                const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
                const prefix = isPiecesOnly ? 'Peças' : 'Faturamento';
                monthTitle = `${prefix} (${monthNames[parseInt(m, 10)-1]}/${y})`;
                monthCaption = 'Último mês com faturamento';
            }

            const elMonthTitle = document.getElementById('kpi-month-title');
            const elMonthRev = document.getElementById('kpi-month-revenue');
            const elMonthSub = document.getElementById('kpi-month-sub');
            const elMonthCap = document.getElementById('kpi-month-caption');

            if (elMonthTitle) elMonthTitle.textContent = monthTitle;
            if (elMonthRev) {
                elMonthRev.textContent = isPiecesOnly 
                    ? `${numberFormatter.format(monthPieces)} pçs` 
                    : formatBRL(monthRevenue);
            }
            if (elMonthSub) {
                if (isBoth) {
                    elMonthSub.innerHTML = `<i class='bx bx-package'></i> ${numberFormatter.format(monthPieces)} pçs`;
                    elMonthSub.style.display = 'inline-flex';
                } else {
                    elMonthSub.style.display = 'none';
                }
            }
            if (elMonthCap) elMonthCap.textContent = monthCaption;

            // KPI 3: Dia Atual / Último Dia
            const todayKey = formatDateISO(now);
            let dayRevenue = dailyRevenueMap[todayKey] || 0;
            let dayPieces = dailyPiecesMap[todayKey] || 0;
            let dayTitle = isPiecesOnly ? 'Peças do Dia' : 'Faturamento do Dia';
            let dayDateStr = 'Hoje';

            if (dayRevenue === 0 && Object.keys(dailyRevenueMap).length > 0) {
                const sortedDays = Object.keys(dailyRevenueMap).sort().reverse();
                const lastDayKey = sortedDays[0];
                dayRevenue = dailyRevenueMap[lastDayKey] || 0;
                dayPieces = dailyPiecesMap[lastDayKey] || 0;
                const parts = lastDayKey.split('-');
                dayTitle = isPiecesOnly ? 'Último Dia (Peças)' : 'Último Dia Faturado';
                dayDateStr = `${parts[2]}/${parts[1]}/${parts[0]}`;
            }

            const elDayTitle = document.getElementById('kpi-day-title');
            const elDayRev = document.getElementById('kpi-day-revenue');
            const elDaySub = document.getElementById('kpi-day-sub');
            const elDayDate = document.getElementById('kpi-day-date');

            if (elDayTitle) elDayTitle.textContent = dayTitle;
            if (elDayRev) {
                elDayRev.textContent = isPiecesOnly 
                    ? `${numberFormatter.format(dayPieces)} pçs` 
                    : formatBRL(dayRevenue);
            }
            if (elDaySub) {
                if (isBoth) {
                    elDaySub.innerHTML = `<i class='bx bx-package'></i> ${numberFormatter.format(dayPieces)} pçs`;
                    elDaySub.style.display = 'inline-flex';
                } else {
                    elDaySub.style.display = 'none';
                }
            }
            if (elDayDate) elDayDate.textContent = dayDateStr;
        }

        // KPI 4: Clientes Booking / Faturados (ou Pedidos / Média por NF quando houver apenas 1 CNPJ)
        const totalClients = activeClientsSet.size;
        const elClientsTitle = document.getElementById('kpi-clients-title');
        const elActiveClients = document.getElementById('kpi-active-clients');
        const elClientsCoverage = document.getElementById('kpi-clients-coverage');

        // KPI 5: Redes / Grupos (ou Mix de Produtos SKUs quando houver apenas 1 CNPJ)
        const totalGroups = activeGroupsSet.size;
        const elGroupsTitle = document.getElementById('kpi-groups-title');
        const elActiveGroups = document.getElementById('kpi-active-groups');
        const elGroupsCoverage = document.getElementById('kpi-groups-coverage');

        if (totalClients === 1) {
            const uniqueSkusSet = new Set();
            const uniqueCatsSet = new Set();
            data.forEach(it => {
                const sku = (it.p || it.c_prod || it.d_prod || '').toString().trim();
                if (sku) uniqueSkusSet.add(sku);
                const cat = (it.sg || it.cl || '').toString().trim();
                if (cat && cat !== '-') uniqueCatsSet.add(cat);
            });
            const avgOrderVal = totalRevenue / Math.max(uniqueOrdersCount, 1);
            const avgOrderPcs = Math.round(totalPieces / Math.max(uniqueOrdersCount, 1));

            if (isExtrato) {
                if (elClientsTitle) elClientsTitle.textContent = 'Pedidos da Loja';
                if (elActiveClients) elActiveClients.textContent = `${numberFormatter.format(uniqueOrdersCount)} ${uniqueOrdersCount === 1 ? 'pedido' : 'pedidos'}`;
                if (elClientsCoverage) elClientsCoverage.textContent = `média de ${formatBRL(avgOrderVal)} (${avgOrderPcs} pçs) / ped.`;
            } else {
                if (elClientsTitle) elClientsTitle.textContent = 'Média por Nota Fiscal';
                if (elActiveClients) elActiveClients.textContent = isPiecesOnly ? `${numberFormatter.format(avgOrderPcs)} pçs / NF` : formatBRL(avgOrderVal);
                if (elClientsCoverage) elClientsCoverage.textContent = `em ${numberFormatter.format(uniqueOrdersCount)} ${uniqueOrdersCount === 1 ? 'NF emitida' : 'NFs emitidas'}`;
            }

            if (elGroupsTitle) elGroupsTitle.textContent = 'Mix de Produtos (SKUs)';
            if (elActiveGroups) elActiveGroups.textContent = `${numberFormatter.format(uniqueSkusSet.size)} SKUs`;
            const catsCount = Math.max(uniqueCatsSet.size, 1);
            if (elGroupsCoverage) elGroupsCoverage.textContent = `em ${catsCount} ${catsCount === 1 ? 'categoria comprada' : 'categorias compradas'}`;
        } else {
            if (elClientsTitle) elClientsTitle.textContent = isExtrato ? 'Clientes Booking' : 'Clientes Faturados';
            if (elActiveClients) elActiveClients.textContent = numberFormatter.format(totalClients);
            if (elClientsCoverage) elClientsCoverage.textContent = isExtrato ? 'lojas com pedidos em carteira' : 'lojas com compras ativas';

            if (elGroupsTitle) elGroupsTitle.textContent = 'Redes / Grupos';
            if (elActiveGroups) elActiveGroups.textContent = numberFormatter.format(totalGroups);
            if (elGroupsCoverage) elGroupsCoverage.textContent = isExtrato ? 'redes com pedidos programados' : 'redes corporativas';
        }

        // KPI 6: Ticket Médio / Média de Peças
        const avgTicket = totalClients > 0 ? (totalRevenue / totalClients) : 0;
        const avgPieces = totalClients > 0 ? (totalPieces / totalClients) : 0;
        const elTicketTitle = document.getElementById('kpi-ticket-title');
        const elAvgTicket = document.getElementById('kpi-avg-ticket');
        const elTicketSub = document.getElementById('kpi-ticket-sub');
        // KPI 7: Dias sem Faturamento / Próxima Entrega
        const cardDays = document.getElementById('kpi-card-days-no-billing');
        if (cardDays) {
            cardDays.style.display = 'block';
            cardDays.classList.remove('highlight-emerald', 'highlight-amber', 'highlight-red', 'highlight-blue');
            const titleEl = document.getElementById('kpi-days-no-billing-title');
            const valEl = document.getElementById('kpi-days-no-billing-val');
            const subEl = document.getElementById('kpi-days-no-billing-sub');
            const footEl = document.getElementById('kpi-days-no-billing-footer');
            const iconBadge = document.getElementById('kpi-days-no-billing-icon');

            const now = new Date();
            const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());

            if (isExtrato) {
                if (titleEl) titleEl.textContent = 'Próxima Entrega';
                if (iconBadge) iconBadge.innerHTML = "<i class='bx bx-calendar-event'></i>";
                let nextDeliveryDate = null;
                let minFutureDiff = Infinity;
                let pastLatestDate = null;

                data.forEach(item => {
                    if (!item.d) return;
                    const d = parseDateBR(item.d);
                    if (!d) return;
                    const tD = new Date(d.getFullYear(), d.getMonth(), d.getDate());
                    const diff = Math.round((tD.getTime() - t0.getTime()) / (1000 * 60 * 60 * 24));
                    if (diff >= 0 && diff < minFutureDiff) {
                        minFutureDiff = diff;
                        nextDeliveryDate = d;
                    }
                    if (!pastLatestDate || d > pastLatestDate) {
                        pastLatestDate = d;
                    }
                });

                if (nextDeliveryDate) {
                    const dateFormatted = `${String(nextDeliveryDate.getDate()).padStart(2, '0')}/${String(nextDeliveryDate.getMonth() + 1).padStart(2, '0')}/${nextDeliveryDate.getFullYear()}`;
                    if (minFutureDiff === 0) {
                        if (valEl) valEl.textContent = 'Hoje';
                        if (subEl) { subEl.textContent = 'Programado'; subEl.style.display = 'inline-flex'; }
                        cardDays.classList.add('highlight-emerald');
                        if (footEl) footEl.textContent = 'remessa prevista para hoje';
                    } else if (minFutureDiff === 1) {
                        if (valEl) valEl.textContent = 'Em 1 dia';
                        if (subEl) { subEl.textContent = 'Iminente'; subEl.style.display = 'inline-flex'; }
                        cardDays.classList.add('highlight-amber');
                        if (footEl) footEl.textContent = 'remessa prevista para amanhã';
                    } else {
                        if (valEl) valEl.textContent = `Em ${minFutureDiff} dias`;
                        if (subEl) { subEl.textContent = 'Programado'; subEl.style.display = 'inline-flex'; }
                        cardDays.classList.add('highlight-blue');
                        if (footEl) footEl.textContent = `próxima remessa em ${dateFormatted}`;
                    }
                } else if (pastLatestDate) {
                    const dateFormatted = `${String(pastLatestDate.getDate()).padStart(2, '0')}/${String(pastLatestDate.getMonth() + 1).padStart(2, '0')}/${pastLatestDate.getFullYear()}`;
                    if (valEl) valEl.textContent = 'Em aberto';
                    if (subEl) { subEl.textContent = 'Carteira'; subEl.style.display = 'inline-flex'; }
                    cardDays.classList.add('highlight-blue');
                    if (footEl) footEl.textContent = `última data em ${dateFormatted}`;
                } else {
                    if (valEl) valEl.textContent = '-';
                    if (subEl) subEl.style.display = 'none';
                    if (footEl) footEl.textContent = 'nenhuma entrega programada';
                }
            } else {
                if (titleEl) titleEl.textContent = 'Dias sem Faturamento';
                if (iconBadge) iconBadge.innerHTML = "<i class='bx bx-time-five'></i>";
                let latestDate = null;

                data.forEach(item => {
                    if (!item.d) return;
                    const d = parseDateBR(item.d);
                    if (d && (!latestDate || d > latestDate)) {
                        latestDate = d;
                    }
                });

                if (latestDate) {
                    const t1 = new Date(latestDate.getFullYear(), latestDate.getMonth(), latestDate.getDate());
                    const diffDays = Math.max(0, Math.floor((t0.getTime() - t1.getTime()) / (1000 * 60 * 60 * 24)));
                    const dateFormatted = `${String(latestDate.getDate()).padStart(2, '0')}/${String(latestDate.getMonth() + 1).padStart(2, '0')}/${latestDate.getFullYear()}`;

                    if (diffDays === 0) {
                        if (valEl) valEl.textContent = '0 dias';
                        if (subEl) { subEl.textContent = 'Hoje'; subEl.style.display = 'inline-flex'; }
                        cardDays.classList.add('highlight-emerald');
                    } else if (diffDays === 1) {
                        if (valEl) valEl.textContent = '1 dia';
                        if (subEl) { subEl.textContent = 'Recente'; subEl.style.display = 'inline-flex'; }
                        cardDays.classList.add('highlight-emerald');
                    } else if (diffDays === 2) {
                        if (valEl) valEl.textContent = '2 dias';
                        if (subEl) { subEl.textContent = 'Recente'; subEl.style.display = 'inline-flex'; }
                        cardDays.classList.add('highlight-emerald');
                    } else if (diffDays <= 5) {
                        if (valEl) valEl.textContent = `${diffDays} dias`;
                        if (subEl) { subEl.textContent = 'Atenção'; subEl.style.display = 'inline-flex'; }
                        cardDays.classList.add('highlight-amber');
                    } else {
                        if (valEl) valEl.textContent = `${diffDays} dias`;
                        if (subEl) { subEl.textContent = 'Sem emissão'; subEl.style.display = 'inline-flex'; }
                        cardDays.classList.add('highlight-red');
                    }
                    if (footEl) footEl.textContent = `última NF emitida em ${dateFormatted}`;
                } else {
                    if (valEl) valEl.textContent = '-';
                    if (subEl) { subEl.textContent = 'Sem dados'; subEl.style.display = 'inline-flex'; }
                    if (footEl) footEl.textContent = 'nenhuma NF encontrada';
                }
            }
        }

        // KPI 8: Cobertura de Carteira
        const cardCoverage = document.getElementById('kpi-card-coverage');
        if (cardCoverage) {
            cardCoverage.style.display = 'block';
            cardCoverage.classList.remove('highlight-emerald', 'highlight-amber', 'highlight-blue');
            const titleEl = document.getElementById('kpi-coverage-title');
            const valEl = document.getElementById('kpi-coverage-val');
            const subEl = document.getElementById('kpi-coverage-sub');
            const footEl = document.getElementById('kpi-coverage-footer');
            const iconBadge = document.getElementById('kpi-coverage-icon');

            if (titleEl) titleEl.textContent = 'Cobertura de Carteira';
            if (iconBadge) iconBadge.innerHTML = "<i class='bx bx-pie-chart-alt-2'></i>";

            const baseClients = getActiveClientsList();
            const activeBaseSet = new Set();
            baseClients.forEach(c => {
                const status = (c['CLIENTE ATIVO?'] || c['STATUS'] || '').toString().trim().toUpperCase();
                const cnpj = cleanDigits(c['CNPJ'] || '');
                if (status === 'ATIVO' || !status) {
                    if (cnpj) activeBaseSet.add(cnpj);
                }
            });
            const totalBase = Math.max(activeBaseSet.size || 0, activeClientsSet.size || 0, 63);
            const positiveClients = activeClientsSet.size;
            const pctCoverage = totalBase > 0 ? (positiveClients / totalBase * 100) : 0;

            if (valEl) valEl.textContent = `${pctCoverage.toFixed(1).replace('.', ',')}%`;

            if (subEl) {
                subEl.style.display = 'inline-flex';
                if (pctCoverage >= 75) {
                    subEl.textContent = 'Alta';
                    cardCoverage.classList.add('highlight-emerald');
                } else if (pctCoverage >= 50) {
                    subEl.textContent = 'Média';
                    cardCoverage.classList.add('highlight-amber');
                } else {
                    subEl.textContent = 'Oportunidade';
                    cardCoverage.classList.add('highlight-blue');
                }
            }

            if (footEl) {
                if (isExtrato) {
                    footEl.textContent = `${positiveClients} de ${totalBase} lojas com pedidos`;
                } else {
                    footEl.textContent = `${positiveClients} de ${totalBase} lojas positivadas`;
                }
            }
        }

        const elTicketFooter = document.getElementById('kpi-ticket-footer');

        if (elTicketTitle) {
            if (isExtrato) {
                elTicketTitle.textContent = isPiecesOnly ? 'Média Peças / Cli' : 'Ticket Médio Booking';
            } else {
                elTicketTitle.textContent = isPiecesOnly ? 'Média Peças / Cli' : 'Ticket Médio';
            }
        }
        if (elAvgTicket) {
            elAvgTicket.textContent = isPiecesOnly 
                ? `${numberFormatter.format(Math.round(avgPieces))} pçs` 
                : formatBRL(avgTicket);
        }
        if (elTicketSub) {
            if (isBoth) {
                elTicketSub.innerHTML = `<i class='bx bx-package'></i> ${numberFormatter.format(Math.round(avgPieces))} pçs / cli`;
                elTicketSub.style.display = 'inline-flex';
            } else {
                elTicketSub.style.display = 'none';
            }
        }
        if (elTicketFooter) {
            if (isExtrato) {
                elTicketFooter.textContent = isPiecesOnly ? 'peças por cliente booking' : 'por cliente booking';
            } else {
                elTicketFooter.textContent = isPiecesOnly ? 'peças por cliente faturado' : 'por cliente faturado';
            }
        }

        // KPI 9: Embalado (Pronto para Faturar)
        const cardPackaged = document.getElementById('kpi-card-packaged');
        if (cardPackaged) {
            cardPackaged.style.display = isExtrato ? 'block' : 'none';
            const elPackVal = document.getElementById('kpi-packaged-val');
            const elPackSub = document.getElementById('kpi-packaged-sub');
            const elPackFoot = document.getElementById('kpi-packaged-footer');
            if (elPackVal) {
                elPackVal.textContent = isPiecesOnly 
                    ? `${numberFormatter.format(totalEmbaladoPcs)} pçs` 
                    : formatBRL(totalEmbaladoVal);
            }
            if (elPackSub) {
                if (isBoth) {
                    elPackSub.innerHTML = `<i class='bx bx-package'></i> ${numberFormatter.format(totalEmbaladoPcs)} pçs`;
                    elPackSub.style.display = 'inline-flex';
                } else {
                    elPackSub.style.display = 'none';
                }
            }
            if (elPackFoot) {
                elPackFoot.textContent = `${numberFormatter.format(totalEmbaladoPcs)} pçs prontas para expedição`;
            }
        }

        // KPI 10: Pedidos Cancelados
        const cardCanceled = document.getElementById('kpi-card-canceled');
        if (cardCanceled) {
            cardCanceled.style.display = isExtrato ? 'block' : 'none';
            const elCancVal = document.getElementById('kpi-canceled-val');
            const elCancSub = document.getElementById('kpi-canceled-sub');
            const elCancFoot = document.getElementById('kpi-canceled-footer');
            const baseTotal = totalRevenue + totalCanceladoVal;
            const pctCanc = baseTotal > 0 ? (totalCanceladoVal / baseTotal * 100) : 0;

            if (elCancVal) {
                elCancVal.textContent = isPiecesOnly 
                    ? `${numberFormatter.format(totalCanceladoPcs)} pçs` 
                    : formatBRL(totalCanceladoVal);
            }
            if (elCancSub) {
                if (isBoth) {
                    elCancSub.innerHTML = `<i class='bx bx-x-circle'></i> ${numberFormatter.format(totalCanceladoPcs)} pçs`;
                    elCancSub.style.display = 'inline-flex';
                } else {
                    elCancSub.style.display = 'none';
                }
            }
            if (elCancFoot) {
                elCancFoot.textContent = `${pctCanc.toFixed(1).replace('.', ',')}% de taxa de cancelamento`;
            }
        }

        // KPI 11: Prazo & Desconto (Condição Comercial)
        if (isExtrato) {
            renderCommercialKpiCard(data, clientsMap);
        } else {
            const rawExt = getExtratoData();
            const matchedExt = rawExt.filter(it => {
                const cMatch = resolveClientForItem(it, clientsMap);
                const rawC = it.c || (cMatch && cMatch['CNPJ']) || '';
                const cleanC = cleanDigits(rawC);
                const cKey = cleanC ? cleanC.padStart(14, '0') : (it.cli ? `CLI_${it.cli}` : it.f);
                return cKey && activeClientsSet.has(cKey);
            });
            renderCommercialKpiCard(matchedExt, clientsMap);
        }

        adjustKpiTextFit();
        ensureKpiEyeButtons();
    }

    // --------------------------------------------------------------------------
    // 2. GRÁFICOS POWER BI (Chart.js)
    // --------------------------------------------------------------------------
    const yearPalette = [
        { bg: 'rgba(99, 102, 241, 0.85)', hover: '#6366f1', border: '#4f46e5' },   // Indigo
        { bg: 'rgba(16, 185, 129, 0.85)', hover: '#10b981', border: '#059669' },  // Esmeralda
        { bg: 'rgba(245, 158, 11, 0.85)', hover: '#f59e0b', border: '#d97706' },  // Âmbar
        { bg: 'rgba(236, 72, 153, 0.85)', hover: '#ec4899', border: '#db2777' },  // Rosa
        { bg: 'rgba(139, 92, 246, 0.85)', hover: '#8b5cf6', border: '#7c3aed' },  // Roxo
        { bg: 'rgba(6, 182, 212, 0.85)',  hover: '#06b6d4', border: '#0891b2' },  // Ciano
        { bg: 'rgba(239, 68, 68, 0.85)',  hover: '#ef4444', border: '#dc2626' }   // Vermelho
    ];

    window.switchComparisonMetric = function(metric) {
        currentComparisonMetric = metric;
        document.querySelectorAll('.btn-comp-pill').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.metric === metric);
        });

        const selectedYears = getIndCMSSelectedValues('year');
        const clientsMap = buildClientsMap();
        renderComparisonSection(billingFilteredData, clientsMap, selectedYears, metric);
    };

    function renderComparisonSection(data, clientsMap, selectedYears, metric = 'monthly') {
        const panelEl = document.getElementById('indicators-comparison-panel');
        const canvas = document.getElementById('chart-comparison');
        if (!panelEl || !canvas) return;

        if (!selectedYears || selectedYears.length <= 1) {
            panelEl.style.display = 'none';
            if (chartComparisonInstance) {
                chartComparisonInstance.destroy();
                chartComparisonInstance = null;
            }
    
        }

        const isPiecesMode = (currentKpiDisplayMode === 'pieces');
        panelEl.style.display = 'flex';
        const sortedYears = Array.from(new Set(selectedYears)).sort();

        const badgeEl = document.getElementById('comparison-years-badge');
        if (badgeEl) {
            const unitLabel = isPiecesMode ? ' (Peças)' : ' (Valores)';
            badgeEl.textContent = `${sortedYears.join(' vs ')}${unitLabel}`;
        }

        let labels = [];
        const datasets = [];

        if (metric === 'monthly') {
            labels = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
            sortedYears.forEach((y, idx) => {
                const monthSums = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
                data.forEach(item => {
                    const dObj = parseDateBR(item.d);
                    if (dObj && dObj.getFullYear().toString() === y) {
                        const m = dObj.getMonth();
                        monthSums[m] += isPiecesMode ? (item.q || 0) : (item.v || 0);
                    }
                });

                const color = yearPalette[idx % yearPalette.length];
                datasets.push({
                    label: `Ano ${y}`,
                    data: monthSums,
                    backgroundColor: color.bg,
                    hoverBackgroundColor: color.hover,
                    borderColor: color.border,
                    borderWidth: 1,
                    borderRadius: 4
                });
            });
        } else {
            // Outras 7 métricas: group-real, client, network, group, product, subgroup, class
            const entityTotals = {};
            data.forEach(item => {
                let key = '';
                if (metric === 'group-real') {
                    const clientMatch = resolveClientForItem(item, clientsMap);
                    key = (clientMatch && (clientMatch['GRUPO REAL'] || clientMatch['GRUPO']))
                        ? (clientMatch['GRUPO REAL'] || clientMatch['GRUPO']).trim()
                        : (item.gr || item.g || item.r || 'Outros');
                } else if (metric === 'client') {
                    key = getClientCombinedName(item, clientsMap);
                } else if (metric === 'network') {
                    const clientMatch = resolveClientForItem(item, clientsMap);
                    key = (clientMatch && clientMatch['GRUPO']) ? clientMatch['GRUPO'].trim() : (item.r || item.g || item.f || 'Outras');
                } else if (metric === 'group') {
                    const clientMatch = resolveClientForItem(item, clientsMap);
                    key = (clientMatch && clientMatch['GRUPO REAL']) ? clientMatch['GRUPO REAL'].trim() : (item.gr || item.r || 'Outros');
                } else if (metric === 'product') {
                    key = item.p ? `${item.p}` : 'Sem Referência';
                } else if (metric === 'subgroup') {
                    key = item.sub || 'DIVERSOS';
                } else if (metric === 'class') {
                    key = item.cl || 'OUTROS';
                }
                if (!key) key = 'Outros';
                entityTotals[key] = (entityTotals[key] || 0) + (isPiecesMode ? (item.q || 0) : (item.v || 0));
            });

            const limit = metric === 'class' ? 12 : 8;
            labels = Object.entries(entityTotals)
                .sort((a, b) => b[1] - a[1])
                .slice(0, limit)
                .map(e => e[0]);

            sortedYears.forEach((y, idx) => {
                const yearValues = labels.map(entity => {
                    let sum = 0;
                    data.forEach(item => {
                        const dObj = parseDateBR(item.d);
                        if (dObj && dObj.getFullYear().toString() === y) {
                            let itemKey = '';
                            if (metric === 'group-real') {
                                const clientMatch = resolveClientForItem(item, clientsMap);
                                itemKey = (clientMatch && (clientMatch['GRUPO REAL'] || clientMatch['GRUPO']))
                                    ? (clientMatch['GRUPO REAL'] || clientMatch['GRUPO']).trim()
                                    : (item.gr || item.g || item.r || 'Outros');
                            } else if (metric === 'client') {
                                itemKey = getClientCombinedName(item, clientsMap);
                            } else if (metric === 'network') {
                                const clientMatch = resolveClientForItem(item, clientsMap);
                                itemKey = (clientMatch && clientMatch['GRUPO']) ? clientMatch['GRUPO'].trim() : (item.r || item.g || item.f || 'Outras');
                            } else if (metric === 'group') {
                                const clientMatch = resolveClientForItem(item, clientsMap);
                                itemKey = (clientMatch && clientMatch['GRUPO REAL']) ? clientMatch['GRUPO REAL'].trim() : (item.gr || item.r || 'Outros');
                            } else if (metric === 'product') {
                                itemKey = item.p ? `${item.p}` : 'Sem Referência';
                            } else if (metric === 'subgroup') {
                                itemKey = item.sub || 'DIVERSOS';
                            } else if (metric === 'class') {
                                itemKey = item.cl || 'OUTROS';
                            }
                            if (!itemKey) itemKey = 'Outros';
                            if (itemKey === entity) sum += (isPiecesMode ? (item.q || 0) : (item.v || 0));
                        }
                    });
                    return Math.round(sum * 100) / 100;
                });

                const color = yearPalette[idx % yearPalette.length];
                datasets.push({
                    label: `Ano ${y}`,
                    data: yearValues,
                    backgroundColor: color.bg,
                    hoverBackgroundColor: color.hover,
                    borderColor: color.border,
                    borderWidth: 1,
                    borderRadius: 4
                });
            });
        }

        if (chartComparisonInstance) {
            chartComparisonInstance.destroy();
        }

        const ctx = canvas.getContext('2d');
        chartComparisonInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: datasets
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: true,
                        position: 'top',
                        labels: {
                            color: '#e2e8f0',
                            font: { size: 12, weight: 600 },
                            usePointStyle: true,
                            pointStyle: 'circle',
                            padding: 16
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(15, 23, 42, 0.95)',
                        borderColor: 'rgba(99, 102, 241, 0.4)',
                        borderWidth: 1,
                        padding: 12,
                        callbacks: {
                            label: function(context) {
                                const val = context.parsed.y;
                                const dsLabel = context.dataset.label || '';
                                const dsIdx = context.datasetIndex;
                                let diffStr = '';
                                if (dsIdx > 0) {
                                    const prevVal = context.chart.data.datasets[dsIdx - 1].data[context.dataIndex] || 0;
                                    if (prevVal > 0) {
                                        const pct = ((val - prevVal) / prevVal) * 100;
                                        const sign = pct >= 0 ? '+' : '';
                                        diffStr = ` (${sign}${pct.toFixed(1)}% vs ${context.chart.data.datasets[dsIdx - 1].label.replace('Ano ', '')})`;
                                    }
                                }
                                const valFormatted = isPiecesMode 
                                    ? `${numberFormatter.format(val)} pçs` 
                                    : formatBRL(val);
                                return `${dsLabel}: ${valFormatted}${diffStr}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: {
                            color: '#94a3b8',
                            font: { size: 11 },
                            maxRotation: 25,
                            minRotation: 0,
                            callback: function(val, index) {
                                const label = this.getLabelForValue(val);
                                return (label && label.length > 22) ? label.slice(0, 20) + '...' : label;
                            }
                        }
                    },
                    y: {
                        grid: { color: 'rgba(255, 255, 255, 0.06)' },
                        ticks: {
                            color: '#94a3b8',
                            font: { size: 11 },
                            callback: function(val) {
                                if (isPiecesMode) {
                                    if (val >= 1000000) return `${(val/1000000).toFixed(1)}M pçs`;
                                    if (val >= 1000) return `${(val/1000).toFixed(0)}k pçs`;
                                    return `${val} pçs`;
                                }
                                if (val >= 1000000) return `R$ ${(val/1000000).toFixed(1)}M`;
                                if (val >= 1000) return `R$ ${(val/1000).toFixed(0)}k`;
                                return `R$ ${val}`;
                            }
                        }
                    }
                }
            },
            plugins: [dailyDataLabelsPlugin]
        });
        refreshOpenChartTextView('chart-comparison');
    }

    function renderCharts(data, clientsMap) {
        if (!window.Chart) {
            console.warn('Chart.js ainda não carregado.');
    
        }

        const selectedYears = getIndCMSSelectedValues('year');
        const isExtrato = (currentDatasetType === 'extrato');

        // Atualizar títulos dos gráficos e seções conforme o modo (Extrato/Booking vs Faturamento)
        const elDailyTitle = document.getElementById('chart-daily-title-text');
        const elDailySub = document.getElementById('chart-daily-subtitle');
        if (elDailyTitle) elDailyTitle.textContent = isExtrato ? 'Planejamento de Programação' : 'Evolução Diária do Faturamento';
        if (elDailySub) elDailySub.textContent = isExtrato ? 'Entregas programadas por dia com curva de tendência e pontos interativos' : 'Faturamento por dia com curva de tendência e pontos interativos';

        const elMonthlyTitle = document.getElementById('chart-monthly-title-text');
        const elMonthlySub = document.getElementById('chart-monthly-subtitle');
        if (elMonthlyTitle) elMonthlyTitle.textContent = isExtrato ? 'Planejamento Mensal' : 'Faturamento Mensal';
        if (elMonthlySub) elMonthlySub.textContent = isExtrato ? 'Previsão e comparativo de entregas programadas por mês (Booking)' : 'Comparativo de vendas por mês';

        const elGroupTitle = document.getElementById('chart-group-title-text');
        const elGroupSub = document.getElementById('chart-group-subtitle');
        if (elGroupTitle) elGroupTitle.textContent = isExtrato ? 'Planejamento por Grupo Real' : 'Faturamento por Grupo Real';
        if (elGroupSub) elGroupSub.textContent = isExtrato ? 'Distribuição do booking entre os principais grupos econômicos' : 'Distribuição entre os principais grupos econômicos';

        const elCommercialGroupTitle = document.getElementById('chart-commercial-group-title-text');
        const elCommercialGroupSub = document.getElementById('chart-commercial-group-subtitle');
        if (elCommercialGroupTitle) elCommercialGroupTitle.textContent = isExtrato ? 'Planejamento por Grupo' : 'Faturamento por Grupo';
        if (elCommercialGroupSub) elCommercialGroupSub.textContent = isExtrato ? 'Distribuição do booking por grupo comercial e bandeira' : 'Distribuição entre os grupos comerciais e bandeiras';

        const elCompMonthly = document.getElementById('comp-label-monthly');
        const elCompGroupReal = document.getElementById('comp-label-group-real');
        if (elCompMonthly) elCompMonthly.textContent = isExtrato ? 'Planejamento Mensal' : 'Faturamento Mensal';
        if (elCompGroupReal) elCompGroupReal.textContent = isExtrato ? 'Planejamento Grupo Real' : 'Grupo Real';

        const elRankingGeneralSub = document.getElementById('ranking-general-subtitle');
        if (elRankingGeneralSub) {
            elRankingGeneralSub.textContent = isExtrato 
                ? 'Maiores desempenhos em pedidos e planejamento de vendas no período' 
                : 'Maiores desempenhos em vendas no período selecionado';
        }
        const elRankingProductsSub = document.getElementById('ranking-products-subtitle');
        if (elRankingProductsSub) {
            elRankingProductsSub.textContent = isExtrato 
                ? 'Referências programadas, modelos, divisões e pedidos em carteira' 
                : 'Referências mais vendidas, modelos, divisões e maiores notas fiscais emitidas';
        }

        const elNfCardTitle = document.getElementById('ranking-nf-title-label');
        if (elNfCardTitle) elNfCardTitle.textContent = isExtrato ? 'Pedidos / Carteira' : 'Notas Fiscais';
        const elNfCardBadge = document.getElementById('ranking-nf-badge-label');
        if (elNfCardBadge) elNfCardBadge.textContent = isExtrato ? 'Booking' : 'Faturamento';

        // Se mais de 1 ano estiver selecionado, renderiza o gráfico comparativo
        if (selectedYears && selectedYears.length > 1) {
            renderComparisonSection(data, clientsMap, selectedYears, currentComparisonMetric);
        } else {
            const panelEl = document.getElementById('indicators-comparison-panel');
            if (panelEl) panelEl.style.display = 'none';
            if (chartComparisonInstance) {
                chartComparisonInstance.destroy();
                chartComparisonInstance = null;
            }
        }

        // Gráfico 1: Evolução Diária
        renderDailyChart(data);

        // Gráfico 2: Faturamento Mensal
        renderMonthlyChart(data);

        // Gráfico 3: Faturamento por Grupo Real
        renderGroupChart(data, clientsMap);

        // Gráfico 4: Faturamento por Grupo Comercial
        renderCommercialGroupChart(data, clientsMap);

        refreshOpenChartTextViews();
    }

        const dailyDataLabelsPlugin = {
        id: 'dailyDataLabels',
        afterDatasetsDraw(chart) {
            if (!showDailyChartValues) return;
            const ctx = chart.ctx;
            const meta = chart.getDatasetMeta(0);
            if (!meta || !meta.data) return;

            ctx.save();
            ctx.font = '600 10px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            const isPieces = (currentKpiDisplayMode === 'pieces');

            meta.data.forEach((element, index) => {
                const val = chart.data.datasets[0].data[index];
                if (!val || val <= 0) return;
                const text = formatCompactChartValue(val, isPieces);
                if (!text) return;

                const x = element.x;
                const y = element.y - 6;
                const padX = 4;
                const padY = 2;
                const textWidth = ctx.measureText(text).width;
                ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
                ctx.beginPath();
                if (typeof ctx.roundRect === 'function') {
                    ctx.roundRect(x - (textWidth / 2) - padX, y - 11 - padY, textWidth + (padX * 2), 13 + (padY * 2), 3);
                } else {
                    ctx.rect(x - (textWidth / 2) - padX, y - 11 - padY, textWidth + (padX * 2), 13 + (padY * 2));
                }
                ctx.fill();

                ctx.fillStyle = (currentDatasetType === 'extrato') ? '#93c5fd' : '#6ee7b7';
                ctx.fillText(text, x, y);
            });
            ctx.restore();
        }
    };

    function renderDailyChart(data) {
        const canvas = document.getElementById('chart-daily-revenue');
        if (!canvas) return;

        const isPiecesMode = (currentKpiDisplayMode === 'pieces');
        const isBoth = (currentKpiDisplayMode === 'both');
        const dailyVal = {};
        const dailyPieces = {};

        data.forEach(item => {
            const dObj = parseDateBR(item.d);
            if (dObj) {
                const k = formatDateISO(dObj);
                dailyVal[k] = (dailyVal[k] || 0) + (item.v || 0);
                dailyPieces[k] = (dailyPieces[k] || 0) + (item.q || 0);
            }
        });

        const sortedDays = Object.keys(dailyVal).sort();
        const labels = sortedDays.map(dStr => {
            const [y, m, d] = dStr.split('-');
            return `${d}/${m}`;
        });
        const values = sortedDays.map(dStr => isPiecesMode ? dailyPieces[dStr] : dailyVal[dStr]);

        const isExtrato = (currentDatasetType === 'extrato');
        const countBadge = document.getElementById('chart-daily-count');
        if (countBadge) {
            countBadge.textContent = isExtrato ? `${sortedDays.length} datas programadas` : `${sortedDays.length} dias faturados`;
        }

        const titleDailyEl = document.getElementById('chart-daily-title-text');
        const subtitleDailyEl = document.getElementById('chart-daily-subtitle-text');
        if (titleDailyEl) {
            titleDailyEl.textContent = isExtrato ? 'Planejamento de Programação' : 'Evolução Diária do Faturamento';
        }
        if (subtitleDailyEl) {
            subtitleDailyEl.textContent = isExtrato
                ? 'Programação diária de entregas por data com curva de tendência e pontos interativos'
                : 'Faturamento por dia com curva de tend\u00EAncia e pontos interativos';
        }

        if (chartDailyInstance) {
            chartDailyInstance.destroy();
        }

        const ctx = canvas.getContext('2d');
        const gradient = ctx.createLinearGradient(0, 0, 0, 300);
        const dailyColor = isExtrato ? '#3b82f6' : '#10b981';
        const dailyRgb = isExtrato ? '59, 130, 246' : '16, 185, 129';
        gradient.addColorStop(0, `rgba(${dailyRgb}, 0.45)`);
        gradient.addColorStop(1, `rgba(${dailyRgb}, 0.02)`);

        chartDailyInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: isPiecesMode ? (isExtrato ? 'Volume Programado (Peças)' : 'Volume (Peças)') : (isExtrato ? 'Booking Programado (R$)' : 'Faturamento (R$)'),
                    data: values,
                    borderColor: dailyColor,
                    borderWidth: 2.5,
                    backgroundColor: gradient,
                    fill: true,
                    tension: 0.35,
                    pointBackgroundColor: dailyColor,
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 1.5,
                    pointRadius: sortedDays.length > 50 ? 2 : 4,
                    pointHoverRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: 'rgba(15, 23, 42, 0.95)',
                        borderColor: 'rgba(99, 102, 241, 0.4)',
                        borderWidth: 1,
                        padding: 10,
                        titleColor: '#f8fafc',
                        bodyColor: '#10b981',
                        bodyFont: { weight: 'bold', size: 13 },
                        callbacks: {
                            label: function(context) {
                                const dayKey = sortedDays[context.dataIndex];
                                const prefix = isExtrato ? 'Booking: ' : 'Faturamento: ';
                                if (isPiecesMode) {
                                    return `Volume: ${numberFormatter.format(context.parsed.y)} pçs`;
                                } else if (isBoth) {
                                    const p = dailyPieces[dayKey] || 0;
                                    return `${prefix}${formatBRL(context.parsed.y)} (${numberFormatter.format(p)} pçs)`;
                                }
                                return `${prefix}${formatBRL(context.parsed.y)}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { color: 'rgba(255, 255, 255, 0.04)' },
                        ticks: { color: '#94a3b8', font: { size: 11 }, maxRotation: 45 }
                    },
                    y: {
                        grid: { color: 'rgba(255, 255, 255, 0.06)' },
                        ticks: {
                            color: '#94a3b8',
                            font: { size: 11 },
                            callback: function(val) {
                                if (isPiecesMode) {
                                    if (val >= 1000) return `${(val/1000).toFixed(0)}k pçs`;
                                    return `${val} pçs`;
                                }
                                if (val >= 1000000) return `R$ ${(val/1000000).toFixed(1)}M`;
                                if (val >= 1000) return `R$ ${(val/1000).toFixed(0)}k`;
                                return `R$ ${val}`;
                            }
                        }
                    }
                }
            },
            plugins: [dailyDataLabelsPlugin]
        });
    }

    function renderMonthlyChart(data) {
        const canvas = document.getElementById('chart-monthly-revenue');
        if (!canvas) return;

        const isPiecesMode = (currentKpiDisplayMode === 'pieces');
        const isBoth = (currentKpiDisplayMode === 'both');
        const monthlyVal = {};
        const monthlyPieces = {};

        data.forEach(item => {
            const dObj = parseDateBR(item.d);
            if (dObj) {
                const k = `${dObj.getFullYear()}-${(dObj.getMonth()+1).toString().padStart(2, '0')}`;
                monthlyVal[k] = (monthlyVal[k] || 0) + (item.v || 0);
                monthlyPieces[k] = (monthlyPieces[k] || 0) + (item.q || 0);
            }
        });

        const isExtrato = (currentDatasetType === 'extrato');
        const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
        const sortedMonths = Object.keys(monthlyVal).sort();
        const labels = sortedMonths.map(mStr => {
            const [y, m] = mStr.split('-');
            return `${monthNames[parseInt(m, 10)-1]}/${y.slice(2)}`;
        });
        const values = sortedMonths.map(mStr => isPiecesMode ? monthlyPieces[mStr] : monthlyVal[mStr]);

        if (chartMonthlyInstance) {
            chartMonthlyInstance.destroy();
        }

        const ctx = canvas.getContext('2d');
        chartMonthlyInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: isPiecesMode ? (isExtrato ? 'Volume Mensal (Peças)' : 'Volume Mensal (Peças)') : (isExtrato ? 'Planejamento Mensal (R$)' : 'Faturamento Mensal (R$)'),
                    data: values,
                    backgroundColor: isExtrato ? 'rgba(59, 130, 246, 0.85)' : 'rgba(16, 185, 129, 0.85)',
                    hoverBackgroundColor: isExtrato ? '#3b82f6' : '#10b981',
                    borderRadius: 6,
                    borderSkipped: false
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: 'rgba(15, 23, 42, 0.95)',
                        borderColor: 'rgba(16, 185, 129, 0.4)',
                        borderWidth: 1,
                        padding: 10,
                        callbacks: {
                            label: function(context) {
                                const mKey = sortedMonths[context.dataIndex];
                                const prefix = isExtrato ? 'Booking: ' : 'Faturamento: ';
                                if (isPiecesMode) {
                                    return `Volume: ${numberFormatter.format(context.parsed.y)} pçs`;
                                } else if (isBoth) {
                                    const p = monthlyPieces[mKey] || 0;
                                    return `${prefix}${formatBRL(context.parsed.y)} (${numberFormatter.format(p)} pçs)`;
                                }
                                return `${prefix}${formatBRL(context.parsed.y)}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { color: '#94a3b8', font: { size: 11 } }
                    },
                    y: {
                        grid: { color: 'rgba(255, 255, 255, 0.06)' },
                        ticks: {
                            color: '#94a3b8',
                            font: { size: 11 },
                            callback: function(val) {
                                if (isPiecesMode) {
                                    if (val >= 1000) return `${(val/1000).toFixed(0)}k pçs`;
                                    return `${val} pçs`;
                                }
                                if (val >= 1000) return `R$ ${(val/1000).toFixed(0)}k`;
                                return `R$ ${val}`;
                            }
                        }
                    }
                }
            },
            plugins: [dailyDataLabelsPlugin]
        });
    }

    function renderGroupChart(data, clientsMap) {
        const canvas = document.getElementById('chart-group-revenue');
        if (!canvas) return;

        const isPiecesMode = (currentKpiDisplayMode === 'pieces');
        const isBoth = (currentKpiDisplayMode === 'both');
        const groupVal = {};
        const groupPieces = {};

        data.forEach(item => {
            const clientMatch = resolveClientForItem(item, clientsMap);
            let grupo = (clientMatch && (clientMatch['GRUPO REAL'] || clientMatch['GRUPO'])) 
                ? (clientMatch['GRUPO REAL'] || clientMatch['GRUPO']).trim() 
                : (item.gr || item.g || item.r || 'Não Vinculado');

            if (!grupo) grupo = 'Não Vinculado';
            groupVal[grupo] = (groupVal[grupo] || 0) + (item.v || 0);
            groupPieces[grupo] = (groupPieces[grupo] || 0) + (item.q || 0);
        });

        // Top 7 grupos + "Outros"
        const sortedGroups = Object.entries(isPiecesMode ? groupPieces : groupVal).sort((a, b) => b[1] - a[1]);
        const topCount = 7;
        const topGroups = sortedGroups.slice(0, topCount);
        const otherGroups = sortedGroups.slice(topCount);

        const labels = topGroups.map(g => g[0]);
        const values = topGroups.map(g => g[1]);

        if (otherGroups.length > 0) {
            const otherSum = otherGroups.reduce((acc, curr) => acc + curr[1], 0);
            labels.push('Outros Grupos');
            values.push(otherSum);
        }

        if (chartGroupInstance) {
            chartGroupInstance.destroy();
        }

        const colors = [
            '#6366f1', '#10b981', '#f59e0b', '#ec4899', 
            '#8b5cf6', '#06b6d4', '#3b82f6', '#64748b'
        ];

        const isExtrato = (currentDatasetType === 'extrato');
        const ctx = canvas.getContext('2d');
        chartGroupInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: isPiecesMode ? 'Volume por Grupo (Peças)' : (isExtrato ? 'Planejamento por Grupo (R$)' : 'Faturamento por Grupo (R$)'),
                    data: values,
                    backgroundColor: colors.slice(0, labels.length),
                    borderRadius: 6
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: 'rgba(15, 23, 42, 0.95)',
                        borderColor: 'rgba(255, 255, 255, 0.1)',
                        borderWidth: 1,
                        padding: 10,
                        callbacks: {
                            label: function(context) {
                                const gName = labels[context.dataIndex];
                                const prefix = isExtrato ? 'Booking: ' : 'Faturamento: ';
                                if (isPiecesMode) {
                                    return `Volume: ${numberFormatter.format(context.parsed.x)} pçs`;
                                } else if (isBoth && groupPieces[gName] !== undefined) {
                                    return `${prefix}${formatBRL(context.parsed.x)} (${numberFormatter.format(groupPieces[gName])} pçs)`;
                                }
                                return `${prefix}${formatBRL(context.parsed.x)}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { color: 'rgba(255, 255, 255, 0.06)' },
                        ticks: {
                            color: '#94a3b8',
                            font: { size: 10 },
                            callback: function(val) {
                                if (isPiecesMode) {
                                    if (val >= 1000) return `${(val/1000).toFixed(0)}k pçs`;
                                    return `${val} pçs`;
                                }
                                if (val >= 1000) return `R$ ${(val/1000).toFixed(0)}k`;
                                return `R$ ${val}`;
                            }
                        }
                    },
                    y: {
                        grid: { display: false },
                        ticks: { color: '#f8fafc', font: { size: 11, weight: '500' } }
                    }
                }
            },
            plugins: [dailyDataLabelsPlugin]
        });
    }

    function renderCommercialGroupChart(data, clientsMap) {
        const canvas = document.getElementById('chart-commercial-group-revenue');
        if (!canvas) return;

        const isPiecesMode = (currentKpiDisplayMode === 'pieces');
        const isBoth = (currentKpiDisplayMode === 'both');
        const groupVal = {};
        const groupPieces = {};

        data.forEach(item => {
            const clientMatch = resolveClientForItem(item, clientsMap);
            let grupo = (clientMatch && clientMatch['GRUPO']) 
                ? clientMatch['GRUPO'].trim() 
                : (item.g || item.r || 'Não Vinculado');

            if (!grupo) grupo = 'Não Vinculado';
            groupVal[grupo] = (groupVal[grupo] || 0) + (item.v || 0);
            groupPieces[grupo] = (groupPieces[grupo] || 0) + (item.q || 0);
        });

        // Top 7 grupos + "Outros"
        const sortedGroups = Object.entries(isPiecesMode ? groupPieces : groupVal).sort((a, b) => b[1] - a[1]);
        const topCount = 7;
        const topGroups = sortedGroups.slice(0, topCount);
        const otherGroups = sortedGroups.slice(topCount);

        const labels = topGroups.map(g => g[0]);
        const values = topGroups.map(g => g[1]);

        if (otherGroups.length > 0) {
            const otherSum = otherGroups.reduce((acc, curr) => acc + curr[1], 0);
            labels.push('Outros Grupos');
            values.push(otherSum);
        }

        if (chartCommercialGroupInstance) {
            chartCommercialGroupInstance.destroy();
        }

        const colors = [
            '#8b5cf6', '#ec4899', '#3b82f6', '#10b981', 
            '#f59e0b', '#06b6d4', '#6366f1', '#64748b'
        ];

        const isExtrato = (currentDatasetType === 'extrato');
        const ctx = canvas.getContext('2d');
        chartCommercialGroupInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: isPiecesMode ? 'Volume por Grupo (Peças)' : (isExtrato ? 'Planejamento por Grupo (R$)' : 'Faturamento por Grupo (R$)'),
                    data: values,
                    backgroundColor: colors.slice(0, labels.length),
                    borderRadius: 6
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: 'rgba(15, 23, 42, 0.95)',
                        borderColor: 'rgba(255, 255, 255, 0.1)',
                        borderWidth: 1,
                        padding: 10,
                        callbacks: {
                            label: function(context) {
                                const gName = labels[context.dataIndex];
                                const prefix = isExtrato ? 'Booking: ' : 'Faturamento: ';
                                if (isPiecesMode) {
                                    return `Volume: ${numberFormatter.format(context.parsed.x)} pçs`;
                                } else if (isBoth && groupPieces[gName] !== undefined) {
                                    return `${prefix}${formatBRL(context.parsed.x)} (${numberFormatter.format(groupPieces[gName])} pçs)`;
                                }
                                return `${prefix}${formatBRL(context.parsed.x)}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { color: 'rgba(255, 255, 255, 0.06)' },
                        ticks: {
                            color: '#94a3b8',
                            font: { size: 10 },
                            callback: function(val) {
                                if (isPiecesMode) {
                                    if (val >= 1000) return `${(val/1000).toFixed(0)}k pçs`;
                                    return `${val} pçs`;
                                }
                                if (val >= 1000) return `R$ ${(val/1000).toFixed(0)}k`;
                                return `R$ ${val}`;
                            }
                        }
                    },
                    y: {
                        grid: { display: false },
                        ticks: { color: '#f8fafc', font: { size: 11, weight: '500' } }
                    }
                }
            },
            plugins: [dailyDataLabelsPlugin]
        });
    }

    // --------------------------------------------------------------------------
    // 3. RANKINGS COMERCIAIS TOP 10
    // --------------------------------------------------------------------------
        function updateStdProductKpis(data) {
        const container = document.getElementById('std-product-kpis-grid');
        if (!container) return;

        if (!data || data.length === 0) {
            container.innerHTML = '';
            return;
        }

        const isSkuMode = (stdProductGroupMode === 'sku');
        const isExtrato = (currentDatasetType === 'extrato');

        // Atualizar textos dos cabeçalhos conforme dataset
        const titleEl = document.getElementById('products-ranking-title-text');
        const subEl = document.getElementById('products-ranking-subtitle');
        if (titleEl) {
            titleEl.textContent = isExtrato ? 'Desempenho de Produtos: Saldo a Entregar' : 'Desempenho de Produtos: Faturamento Realizado';
        }
        if (subEl) {
            subEl.textContent = isExtrato
                ? 'Análise de referências, volumes físicos e pedidos pendentes na carteira (New Era)'
                : 'Análise de referências faturadas, volumes físicos e faturamento realizado (New Era)';
        }

        const prodTotals = {};
        let totalPieces = 0;
        let totalRevenue = 0;

        data.forEach(item => {
            const pCode = (item.p || '').trim();
            const pDesc = (item.desc || '').trim();
            const pCor = (item.cor || '').toString().trim();
            const pCorUpper = pCor.toUpperCase();
            const key = isSkuMode
                ? `${pCode || 'SEM_REF'}___${pCorUpper || 'UNICA'}`
                : (pCode || pDesc || 'Sem Referência');

            if (!prodTotals[key]) {
                prodTotals[key] = {
                    code: pCode,
                    desc: pDesc,
                    cor: isSkuMode ? pCor : '',
                    name: pDesc || pCode || 'Produto sem descrição',
                    q: 0,
                    v: 0
                };
            }
            const val = item.v || 0;
            const qty = item.q || 0;
            prodTotals[key].v += val;
            prodTotals[key].q += qty;
            totalRevenue += val;
            totalPieces += qty;
        });

        const prodList = Object.values(prodTotals);
        const totalSkus = prodList.length;

        const sortedByVal = [...prodList].sort((a, b) => b.v - a.v);
        const sortedByQty = [...prodList].sort((a, b) => b.q - a.q);

        const topValProd = (sortedByVal.length > 0 && sortedByVal[0].v > 0) ? sortedByVal[0] : null;
        const topQtyProd = (sortedByQty.length > 0 && sortedByQty[0].q > 0) ? sortedByQty[0] : null;

        const renderHeroThumb = (p) => {
            if (!p) return '';
            const urls = getProductImageUrls(p.code, p.cor);
            if (urls.primaryUrl) {
                return `
                    <img class="comp-product-hero-thumb" src="${urls.primaryUrl}" alt="${escapeHTML(p.desc)}" onclick="openProductImageModal('${escapeHTML(p.code)}', '${escapeHTML(p.cor || '')}', '${escapeHTML(p.desc)}')" title="Clique para ampliar foto" ${urls.fallbacks && urls.fallbacks.length > 0 ? `data-fallbacks="${urls.fallbacks.join('|')}"` : ''} onerror="onRankingProductImgError(this)" />
                `;
            }
            return `<div class="comp-product-hero-placeholder"><i class='bx bx-purchase-tag-alt'></i></div>`;
        };

        const heroValHtml = topValProd ? `
            <div class="comp-product-hero-card">
                ${renderHeroThumb(topValProd)}
                <div class="comp-product-hero-info">
                    <div class="comp-product-hero-code">${escapeHTML(topValProd.code)} ${topValProd.cor ? `<span style="font-size: 0.72rem; color: #34d399; font-weight: normal;">(${escapeHTML(topValProd.cor)})</span>` : ''}</div>
                    <div class="comp-product-hero-desc" title="${escapeHTML(topValProd.desc)}">${escapeHTML(topValProd.desc)}</div>
                    <div class="comp-product-hero-val" style="color: #34d399;">
                        <span>${formatBRL(topValProd.v)}</span>
                        <span style="font-size: 0.74rem; color: var(--text-secondary); font-weight: normal;">&bull; ${topValProd.q.toLocaleString('pt-BR')} p\u00E7s</span>
                    </div>
                </div>
            </div>
        ` : `<div style="color: var(--text-secondary); font-size: 0.82rem; padding: 0.75rem 0;">Nenhum produto registrado no período.</div>`;

        const heroQtyHtml = topQtyProd ? `
            <div class="comp-product-hero-card">
                ${renderHeroThumb(topQtyProd)}
                <div class="comp-product-hero-info">
                    <div class="comp-product-hero-code">${escapeHTML(topQtyProd.code)} ${topQtyProd.cor ? `<span style="font-size: 0.72rem; color: #60a5fa; font-weight: normal;">(${escapeHTML(topQtyProd.cor)})</span>` : ''}</div>
                    <div class="comp-product-hero-desc" title="${escapeHTML(topQtyProd.desc)}">${escapeHTML(topQtyProd.desc)}</div>
                    <div class="comp-product-hero-val" style="color: #60a5fa;">
                        <span>${formatBRL(topQtyProd.v)}</span>
                        <span style="font-size: 0.74rem; color: var(--text-secondary); font-weight: normal;">&bull; ${topQtyProd.q.toLocaleString('pt-BR')} p\u00E7s</span>
                    </div>
                </div>
            </div>
        ` : `<div style="color: var(--text-secondary); font-size: 0.82rem; padding: 0.75rem 0;">Nenhum produto registrado no período.</div>`;

        const avgPcs = totalSkus > 0 ? (totalPieces / totalSkus).toFixed(1) : 0;

        container.innerHTML = `
            <!-- KPI 1: Mix de SKUs -->
            <div class="kpi-card highlight-purple">
                <div class="kpi-header">
                    <span class="kpi-title">${isExtrato ? 'Mix de SKUs (Em Carteira)' : 'Mix de SKUs Faturados'}</span>
                    <div class="kpi-icon-badge"><i class='bx bx-barcode'></i></div>
                </div>
                <div class="kpi-value-container">
                    <div class="kpi-value font-mono">${totalSkus.toLocaleString('pt-BR')} SKUs</div>
                </div>
                <div class="kpi-footer" style="flex-direction: column; align-items: flex-start; gap: 0.35rem;">
                    <div style="font-size: 0.78rem; color: var(--text-secondary);">
                        ${isExtrato ? `${totalPieces.toLocaleString('pt-BR')} pçs pendentes na carteira` : `${totalPieces.toLocaleString('pt-BR')} pçs faturadas no período`}
                    </div>
                    <div style="font-size: 0.73rem; color: #a5b4fc;">
                        Média de ${avgPcs} pçs por referência
                    </div>
                </div>
            </div>

            <!-- KPI 2: Volume Físico de Pe\u00E7as -->
            <div class="kpi-card highlight-amber">
                <div class="kpi-header">
                    <span class="kpi-title">${isExtrato ? 'Saldo de Pe\u00E7as a Entregar' : 'Volume de Pe\u00E7as Faturadas'}</span>
                    <div class="kpi-icon-badge"><i class='bx bx-package'></i></div>
                </div>
                <div class="kpi-value-container">
                    <div class="kpi-value font-mono" style="font-size: 1.35rem;">
                        ${totalPieces.toLocaleString('pt-BR')} <span style="font-size: 0.88rem; color: var(--text-secondary); font-weight: normal;">pçs</span>
                    </div>
                </div>
                <div class="kpi-footer" style="flex-direction: column; align-items: stretch; gap: 0.4rem;">
                    <div style="font-size: 0.78rem; color: ${isExtrato ? '#60a5fa' : '#34d399'}; font-weight: 600;">
                        ${formatBRL(totalRevenue)} ${isExtrato ? 'a entregar' : 'faturado'}
                    </div>
                </div>
            </div>

            <!-- KPI 3: Top Produto Faturado / a Entregar -->
            <div class="kpi-card highlight-green">
                <div class="kpi-header">
                    <span class="kpi-title">${isExtrato ? 'Top Produto a Entregar' : 'Top Produto Faturado'}</span>
                    <span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #34d399; font-size: 0.72rem; padding: 2px 7px; border-radius: 4px;">${isExtrato ? 'Maior Demanda' : 'Líder Faturamento'}</span>
                </div>
                ${heroValHtml}
            </div>

            <!-- KPI 4: Produto Líder em Pe\u00E7as -->
            <div class="kpi-card highlight-blue">
                <div class="kpi-header">
                    <span class="kpi-title">${isExtrato ? 'Produto Mais Demandado' : 'Maior Volume em Pe\u00E7as'}</span>
                    <span class="badge" style="background: rgba(99, 102, 241, 0.15); color: #818cf8; font-size: 0.72rem; padding: 2px 7px; border-radius: 4px;">Líder em Peças</span>
                </div>
                ${heroQtyHtml}
            </div>
        `;
    }
    function renderRankings(data, clientsMap) {
        const totalRevenue = data.reduce((acc, curr) => acc + (curr.v || 0), 0);
        const totalPieces = data.reduce((acc, curr) => acc + (curr.q || 0), 0);

        try { renderTopClients(data, clientsMap, totalRevenue, totalPieces); } catch (e) { console.error('[Ranking:Clients]', e); }
        try { renderTopNetworks(data, clientsMap, totalRevenue, totalPieces); } catch (e) { console.error('[Ranking:Networks]', e); }
        try { renderTopGroups(data, clientsMap, totalRevenue, totalPieces); } catch (e) { console.error('[Ranking:Groups]', e); }
        try { renderTopProducts(data, totalRevenue, totalPieces); } catch (e) { console.error('[Ranking:Products]', e); }
        try { renderTopSubGroups(data, totalRevenue, totalPieces); } catch (e) { console.error('[Ranking:SubGroups]', e); }
        try { renderTopClasses(data, totalRevenue, totalPieces); } catch (e) { console.error('[Ranking:Classes]', e); }
        try { renderTopNFs(data, clientsMap, totalRevenue, totalPieces); } catch (e) { console.error('[Ranking:NFs]', e); }
    }

    // Mapeamento de produtos com variantes conhecidas caso a planilha original não possua coluna COR
    const KNOWN_PRODUCT_COLORS = {
        '71042049': 'c013',
        '15169337': 'c002',
        'nev27bon117': 'c052'
    };

    // Helper para gerar URL da imagem do produto e lista de fallbacks exatos
    window.getProductImageUrls = function(productCode, colorVariant) {
        const cleanCode = (productCode || '').toString().trim().toLowerCase();
        let cleanColor = (colorVariant || '').toString().trim().toLowerCase();

        if (!cleanColor && cleanCode && KNOWN_PRODUCT_COLORS[cleanCode]) {
            cleanColor = KNOWN_PRODUCT_COLORS[cleanCode];
        }

        if (!cleanCode) {
            return { primaryUrl: '', fallbackUrl: '', fallbacks: [], hasColor: false };
        }

        const baseUrl = 'https://smarterappblob.blob.core.windows.net/public/1/image/padrao/';
        let primaryUrl = '';
        const fallbacks = [];

        if (cleanColor) {
            // Se tiver variante de cor: testa com cor e se não existir faz fallback para sem cor
            primaryUrl = `${baseUrl}${cleanCode}_${cleanColor}.webp`;
            fallbacks.push(`${baseUrl}${cleanCode}.webp`);
        } else {
            // Sem variante: testa o link exato do produto em minúsculo
            primaryUrl = `${baseUrl}${cleanCode}.webp`;
        }

        return {
            primaryUrl,
            fallbackUrl: fallbacks[0] || '',
            fallbacks,
            hasColor: !!cleanColor
        };
    };

    // Callback inteligente de erro com fila sequencial de fallbacks
    window.onRankingProductImgError = function(img) {
        let chain = [];
        const rawChain = img.getAttribute('data-fallbacks');
        if (rawChain) {
            chain = rawChain.split('|').map(s => s.trim()).filter(Boolean);
        } else {
            const single = img.getAttribute('data-fallback');
            if (single) chain.push(single);
        }

        if (chain.length > 0) {
            const nextUrl = chain.shift();
            img.setAttribute('data-fallbacks', chain.join('|'));
            img.src = nextUrl;
        } else {
            img.onerror = null;
            img.style.display = 'none';
            const placeholder = img.parentElement ? img.parentElement.querySelector('.ranking-product-thumb-placeholder') : null;
            if (placeholder) {
                placeholder.style.display = 'flex';
            }
        }
    };

    // Abrir modal de preview de imagem do produto
    window.openProductImageModal = function(code, color, name) {
        const modal = document.getElementById('product-image-modal');
        if (!modal) return;

        const titleEl = document.getElementById('pim-title');
        const subEl = document.getElementById('pim-subtitle');
        const imgEl = document.getElementById('pim-img');
        const placeholderEl = document.getElementById('pim-placeholder');
        const linkEl = document.getElementById('pim-external-link');

        if (titleEl) titleEl.textContent = name || code || 'Foto do Produto';
        
        const subParts = [];
        if (code) subParts.push(code);
        if (color) subParts.push(`Cor: ${color}`);
        if (subEl) subEl.textContent = subParts.join(' • ') || 'Produto New Era';

        const urls = getProductImageUrls(code, color);

        if (imgEl && placeholderEl) {
            if (urls.primaryUrl) {
                imgEl.style.display = 'block';
                placeholderEl.style.display = 'none';
                let modalFallbacks = [...(urls.fallbacks || [])];
                imgEl.onerror = function() {
                    if (modalFallbacks.length > 0) {
                        const next = modalFallbacks.shift();
                        imgEl.src = next;
                        if (linkEl) linkEl.href = next;
                    } else {
                        imgEl.onerror = null;
                        imgEl.style.display = 'none';
                        placeholderEl.style.display = 'flex';
                    }
                };
                imgEl.src = urls.primaryUrl;
                if (linkEl) {
                    linkEl.href = urls.primaryUrl;
                    linkEl.style.display = 'inline-flex';
                }
            } else {
                imgEl.style.display = 'none';
                placeholderEl.style.display = 'flex';
                if (linkEl) linkEl.style.display = 'none';
            }
        }

        modal.classList.remove('hidden');
    };

    // Renderizar thumbnail de produto na linha do ranking
    window.renderProductThumbHTML = function(item) {
        const urls = getProductImageUrls(item.code, item.cor);
        if (urls.primaryUrl) {
            const fallbacksAttr = urls.fallbacks && urls.fallbacks.length > 0 ? `data-fallbacks="${urls.fallbacks.join('|')}"` : '';
            return `
                <div class="ranking-product-thumb-container" onclick="openProductImageModal('${escapeHTML(item.code || '')}', '${escapeHTML(item.cor || '')}', '${escapeHTML(item.name || '')}')" title="Clique para ampliar foto">
                    <img 
                        class="ranking-product-thumb-img" 
                        src="${urls.primaryUrl}" 
                        alt="${escapeHTML(item.name || '')}" 
                        loading="lazy"
                        ${fallbacksAttr} 
                        onerror="onRankingProductImgError(this)"
                    />
                    <div class="ranking-product-thumb-placeholder" style="display: none;">
                        <i class='bx bx-image-alt'></i>
                    </div>
                </div>
            `;
        }
        return `
            <div class="ranking-product-thumb-container">
                <div class="ranking-product-thumb-placeholder" style="display: flex;">
                    <i class='bx bx-purchase-tag-alt'></i>
                </div>
            </div>
        `;
    };

    window.closeProductImageModal = function() {
        const modal = document.getElementById('product-image-modal');
        if (modal) modal.classList.add('hidden');
    };

    // ==========================================================================
    // MODAL DETALHAMENTO DE PRODUTOS DA NOTA FISCAL / PEDIDO
    // ==========================================================================
    window.openNfItemsModal = function(nfOrDocNum, clientName, dateStr) {
        if (!nfOrDocNum) return;
        const cleanDoc = nfOrDocNum.toString().trim().replace(/^(NF|Pedido)\s*/i, '');
        if (!cleanDoc) return;

        const modal = document.getElementById('nf-items-modal');
        const titleEl = document.getElementById('nf-modal-title');
        const subEl = document.getElementById('nf-modal-subtitle');
        const typeBadgeEl = document.getElementById('nf-modal-type-badge');
        const iconWrapEl = document.getElementById('nf-modal-icon-wrap');
        const iconEl = document.getElementById('nf-modal-icon');
        const tbodyEl = document.getElementById('nf-modal-tbody');
        const totItemsEl = document.getElementById('nf-modal-tot-items');
        const totPiecesEl = document.getElementById('nf-modal-tot-pieces');
        const totValEl = document.getElementById('nf-modal-tot-val');

        if (!modal || !tbodyEl) return;

        // Coleta todos os registros de faturamento e extrato disponíveis
        let allRecords = [];
        try {
            if (typeof getBillingData === 'function') {
                allRecords = allRecords.concat(getBillingData() || []);
            }
        } catch (e) {}
        if (allRecords.length === 0 && window.INITIAL_BILLING_NEW_ERA) {
            allRecords = allRecords.concat(window.INITIAL_BILLING_NEW_ERA || []);
        }

        let extratoRecords = [];
        try {
            if (typeof getExtratoData === 'function') {
                extratoRecords = extratoRecords.concat(getExtratoData() || []);
            }
        } catch (e) {}
        if (extratoRecords.length === 0 && window.INITIAL_EXTRATO_PEDIDOS_NEW_ERA) {
            extratoRecords = extratoRecords.concat(window.INITIAL_EXTRATO_PEDIDOS_NEW_ERA || []);
        }

        const cleanDigitsOnly = cleanDoc.replace(/\D/g, '');

        // 1. Tentar encontrar nos registros de faturamento (Nota Fiscal)
        let matched = allRecords.filter(item => {
            const itNf = (getCleanNfNumber(item) || item.nf || '').toString().trim();
            if (itNf) {
                if (itNf === cleanDoc || itNf.replace(/^0+/, '') === cleanDoc.replace(/^0+/, '')) return true;
                if (cleanDigitsOnly && itNf.replace(/\D/g, '') === cleanDigitsOnly) return true;
            }
            const itPed = (item.ped || '').toString().trim();
            const itPedExt = (item.pedExt || '').toString().trim();
            if (itPed && (itPed === cleanDoc || itPed.replace(/^0+/, '') === cleanDoc.replace(/^0+/, ''))) return true;
            if (itPedExt && (itPedExt === cleanDoc || itPedExt.replace(/^0+/, '') === cleanDoc.replace(/^0+/, ''))) return true;
            if (itNf) {
                const pInfo = getPedidoInfoForNf(itNf);
                if (pInfo) {
                    if (pInfo.ped && (pInfo.ped === cleanDoc || pInfo.ped.replace(/^0+/, '') === cleanDoc.replace(/^0+/, ''))) return true;
                    if (pInfo.pedExt && (pInfo.pedExt === cleanDoc || pInfo.pedExt.replace(/^0+/, '') === cleanDoc.replace(/^0+/, ''))) return true;
                }
            }
            return false;
            if (itNf === cleanDoc) return true;
            if (itNf.replace(/^0+/, '') === cleanDoc.replace(/^0+/, '')) return true;
            if (cleanDigitsOnly && itNf.replace(/\D/g, '') === cleanDigitsOnly) return true;
            return false;
        });

        let isExtratoDoc = false;
        // 2. Se não achou no faturamento, busca no extrato (Pedido em Carteira)
        if (matched.length === 0) {
            matched = extratoRecords.filter(item => {
                const itDoc = (item.ped || item.pedido || item.nf || '').toString().trim();
                const itPedExt = (item.pedExt || '').toString().trim();
                if (itPedExt && (itPedExt === cleanDoc || itPedExt.replace(/^0+/, '') === cleanDoc.replace(/^0+/, ''))) return true;
                if (cleanDigitsOnly && itPedExt && itPedExt.replace(/\D/g, '') === cleanDigitsOnly) return true;
                if (!itDoc) return false;
                if (itDoc === cleanDoc) return true;
                if (itDoc.replace(/^0+/, '') === cleanDoc.replace(/^0+/, '')) return true;
                if (cleanDigitsOnly && itDoc.replace(/\D/g, '') === cleanDigitsOnly) return true;
                return false;
            });
            if (matched.length > 0) isExtratoDoc = true;
        }

        // 3. Fallback de resiliência: se não achou por código direto mas temos loja e data
        if (matched.length === 0 && (clientName || dateStr)) {
            const clientsMap = (typeof buildClientsMap === 'function') ? buildClientsMap() : {};
            matched = allRecords.filter(item => {
                const cMatch = resolveClientForItem(item, clientsMap);
                const fant = cMatch ? (cMatch['FANTASIA'] || cMatch['NOME FANTASIA']) : (item.f || item.z || '');
                const clientOk = (!clientName || fant.toLowerCase().includes(clientName.toLowerCase()) || (item.z && item.z.toLowerCase().includes(clientName.toLowerCase())));
                const dateOk = (!dateStr || item.d === dateStr);
                return clientOk && dateOk;
            });
            if (matched.length === 0) {
                matched = extratoRecords.filter(item => {
                    const cMatch = resolveClientForItem(item, clientsMap);
                    const fant = cMatch ? (cMatch['FANTASIA'] || cMatch['NOME FANTASIA']) : (item.f || item.z || '');
                    const clientOk = (!clientName || fant.toLowerCase().includes(clientName.toLowerCase()) || (item.z && item.z.toLowerCase().includes(clientName.toLowerCase())));
                    const dateOk = (!dateStr || item.d === dateStr);
                    return clientOk && dateOk;
                });
                if (matched.length > 0) isExtratoDoc = true;
            }
        }

        // Título e cabeçalho do modal
        const docLabel = isExtratoDoc ? 'Pedido em Carteira' : 'Nota Fiscal';
        if (titleEl) titleEl.textContent = `${docLabel} nº ${cleanDoc}`;
        if (typeBadgeEl) {
            if (isExtratoDoc) {
                typeBadgeEl.textContent = 'Carteira / A Entregar';
                typeBadgeEl.style.background = 'rgba(59, 130, 246, 0.15)';
                typeBadgeEl.style.color = '#60a5fa';
            } else {
                typeBadgeEl.textContent = 'Faturado';
                typeBadgeEl.style.background = 'rgba(16, 185, 129, 0.15)';
                typeBadgeEl.style.color = '#34d399';
            }
        }
        if (iconWrapEl && iconEl) {
            if (isExtratoDoc) {
                iconWrapEl.style.background = 'rgba(59, 130, 246, 0.15)';
                iconWrapEl.style.color = '#60a5fa';
                iconEl.className = 'bx bx-package';
            } else {
                iconWrapEl.style.background = 'rgba(16, 185, 129, 0.15)';
                iconWrapEl.style.color = '#34d399';
                iconEl.className = 'bx bx-receipt';
            }
        }

        const firstItem = matched[0];
        const storeName = clientName || (firstItem ? (firstItem.f || firstItem.z || 'Loja') : 'Loja');
        const dateIssued = dateStr || (firstItem ? (firstItem.d || '-') : '-');
        let pedBadgesHtml = '';
        if (isExtratoDoc) {
            const firstPed = firstItem ? (firstItem.ped || cleanDoc) : cleanDoc;
            let firstPedExt = firstItem ? (firstItem.pedExt || '') : '';
            if (!firstPedExt && firstPed) firstPedExt = getPedidoExtForPed(firstPed);

            pedBadgesHtml = `Pedido: <strong style="color: #60a5fa;">${escapeHTML(firstPed)}</strong>`;
            if (firstPedExt) {
                pedBadgesHtml += ` &bull; Pedido Externo: <strong style="color: #a5b4fc;">${escapeHTML(firstPedExt)}</strong>`;
            }
        } else {
            const pInfo = getPedidoInfoForNf(cleanDoc);
            const pedVal = pInfo ? pInfo.ped : (firstItem && firstItem.ped ? firstItem.ped : '');
            let pedExtVal = pInfo ? pInfo.pedExt : (firstItem && firstItem.pedExt ? firstItem.pedExt : '');
            if (!pedExtVal && pedVal) pedExtVal = getPedidoExtForPed(pedVal);

            pedBadgesHtml = `NF: <strong style="color: #34d399;">${escapeHTML(cleanDoc)}</strong>`;
            if (pedVal) {
                pedBadgesHtml += ` &bull; Pedido: <strong style="color: #60a5fa;">${escapeHTML(pedVal)}</strong>`;
            }
            if (pedExtVal) {
                pedBadgesHtml += ` &bull; Pedido Externo: <strong style="color: #a5b4fc;">${escapeHTML(pedExtVal)}</strong>`;
            }
        }

        if (subEl) subEl.innerHTML = `${pedBadgesHtml} &bull; Loja: <strong>${escapeHTML(storeName)}</strong> &bull; Emissão: <strong>${escapeHTML(dateIssued)}</strong>`;

        if (matched.length === 0) {
            tbodyEl.innerHTML = `
                <tr>
                    <td colspan="7" style="text-align: center; padding: 2.5rem 1rem; color: var(--text-secondary);">
                        <i class='bx bx-search-alt' style="font-size: 2.2rem; color: rgba(255,255,255,0.25); display: block; margin-bottom: 0.5rem;"></i>
                        Não foram localizados itens detalhados com o código <strong>${escapeHTML(cleanDoc)}</strong> na base de faturamento/extrato carregada.
                    </td>
                </tr>
            `;
            if (totItemsEl) totItemsEl.textContent = '0';
            if (totPiecesEl) totPiecesEl.textContent = '0 pçs';
            if (totValEl) totValEl.textContent = 'R$ 0,00';
            modal.classList.remove('hidden');
            return;
        }

        // Agrupar itens por SKU (código + cor) para somar quantidades e valores
        const skuMap = new Map();
        let totalPieces = 0;
        let totalVal = 0;

        matched.forEach(it => {
            const code = (it.p || it.code || 'SEM_COD').toString().trim();
            const cor = (it.cor || '').toString().trim();
            const key = `${code}__${cor}`;
            const q = it.q || 0;
            const v = (it.v !== undefined && it.v !== null) ? it.v : (it.vg || 0);
            const desc = it.desc || it.name || 'Produto New Era';
            const corNome = it.corNome || '';

            totalPieces += q;
            totalVal += v;

            if (!skuMap.has(key)) {
                skuMap.set(key, {
                    code,
                    cor,
                    corNome,
                    desc,
                    q: 0,
                    v: 0
                });
            }
            const agg = skuMap.get(key);
            agg.q += q;
            agg.v += v;
        });

        const skuList = Array.from(skuMap.values()).sort((a, b) => b.v - a.v);

        let html = '';
        skuList.forEach(sku => {
            const urls = getProductImageUrls(sku.code, sku.cor);
            const unitPrice = sku.q > 0 ? (sku.v / sku.q) : 0;
            const fallbacksAttr = urls.fallbacks && urls.fallbacks.length > 0 ? `data-fallbacks="${urls.fallbacks.join('|')}"` : '';

            const thumbHtml = urls.primaryUrl ? `
                <div class="ranking-product-thumb-container" onclick="openProductImageModal('${escapeHTML(sku.code)}', '${escapeHTML(sku.cor)}', '${escapeHTML(sku.desc)}')" title="Clique para ampliar a foto do produto" style="width: 42px; height: 42px; cursor: pointer; margin: 0 auto;">
                    <img class="ranking-product-thumb-img" src="${urls.primaryUrl}" alt="${escapeHTML(sku.desc)}" loading="lazy" ${fallbacksAttr} onerror="onRankingProductImgError(this)" />
                    <div class="ranking-product-thumb-placeholder" style="display: none;"><i class='bx bx-image-alt'></i></div>
                </div>
            ` : `
                <div class="ranking-product-thumb-container" style="width: 42px; height: 42px; margin: 0 auto;">
                    <div class="ranking-product-thumb-placeholder" style="display: flex;"><i class='bx bx-purchase-tag-alt'></i></div>
                </div>
            `;

            const corHtml = sku.cor ? `
                <span class="badge" style="background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1); padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; color: #f1f5f9;">
                    ${escapeHTML(sku.cor)}${sku.corNome ? ` - ${escapeHTML(sku.corNome)}` : ''}
                </span>
            ` : '<span style="color: var(--text-secondary);">-</span>';

            html += `
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.05); transition: background-color 0.15s ease;">
                    <td style="padding: 6px 8px; text-align: center; vertical-align: middle;">
                        ${thumbHtml}
                    </td>
                    <td style="padding: 6px 8px; vertical-align: middle;">
                        <span class="font-mono font-bold" style="color: #60a5fa; cursor: pointer;" onclick="openProductImageModal('${escapeHTML(sku.code)}', '${escapeHTML(sku.cor)}', '${escapeHTML(sku.desc)}')" title="Clique para ver a foto">${escapeHTML(sku.code)}</span>
                    </td>
                    <td style="padding: 6px 8px; vertical-align: middle; color: #f8fafc;" title="${escapeHTML(sku.desc)}">
                        ${escapeHTML(sku.desc)}
                    </td>
                    <td style="padding: 6px 8px; text-align: center; vertical-align: middle;">
                        ${corHtml}
                    </td>
                    <td style="padding: 6px 8px; text-align: right; vertical-align: middle; font-weight: 600; color: #f8fafc;" class="font-mono">
                        ${sku.q.toLocaleString('pt-BR')}
                    </td>
                    <td style="padding: 6px 8px; text-align: right; vertical-align: middle; color: var(--text-secondary);" class="font-mono">
                        ${formatBRL(unitPrice)}
                    </td>
                    <td style="padding: 6px 8px; text-align: right; vertical-align: middle; font-weight: 700; color: #34d399;" class="font-mono">
                        ${formatBRL(sku.v)}
                    </td>
                </tr>
            `;
        });

        tbodyEl.innerHTML = html;
        if (totItemsEl) totItemsEl.textContent = skuList.length.toString();
        if (totPiecesEl) totPiecesEl.textContent = `${totalPieces.toLocaleString('pt-BR')} pçs`;
        if (totValEl) totValEl.textContent = formatBRL(totalVal);

        modal.classList.remove('hidden');
    };

    window.closeNfItemsModal = function() {
        const modal = document.getElementById('nf-items-modal');
        if (modal) modal.classList.add('hidden');
    };

    function renderRankingListHTML(items, totalRevenue, nameLabel, totalPieces = 0, isProduct = false) {
        if (!items || items.length === 0) {
            return `
                <div style="text-align: center; padding: 2rem 1rem; color: var(--text-secondary); font-size: 0.85rem;">
                    Nenhum dado encontrado para o período selecionado.
                </div>
            `;
        }

        const isPiecesOnly = (currentKpiDisplayMode === 'pieces');
        const isBoth = (currentKpiDisplayMode === 'both');
        const limit = (rankingDisplayLimit === 'all') ? items.length : rankingDisplayLimit;
        const displayedItems = items.slice(0, limit);

        let html = '';
        if (isProduct) {
            html += `
                <div class="ranking-table-col-header" style="display: flex; align-items: center; justify-content: space-between; padding: 0.35rem 0.5rem; font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; font-weight: 600; border-bottom: 1px solid rgba(255,255,255,0.06); margin-bottom: 0.45rem;">
                    <div style="display: flex; align-items: center; gap: 0.45rem;">
                        <span style="width: 20px; text-align: center;">#</span>
                        <span style="width: 36px; text-align: center;">Foto</span>
                        <span>Produto / Referência</span>
                    </div>
                    <div style="text-align: right;">
                        <span>${isPiecesOnly ? 'Peças / %' : (isBoth ? `${(currentDatasetType === 'extrato' ? 'A Entregar' : 'Faturamento')} / Qtd / %` : `${(currentDatasetType === 'extrato' ? 'A Entregar' : 'Faturamento')} / %`)}</span>
                    </div>
                </div>
            `;
        }

        const isNfList = (nameLabel === 'Nota Fiscal' || nameLabel === 'Pedido');

        html += '<div class="ranking-items-list" style="max-height: 480px; overflow-y: auto; padding-right: 4px;">';
        displayedItems.forEach((item, idx) => {
            const pos = idx + 1;
            const itemQty = (item.q !== undefined ? item.q : item.totalQty) || 0;
            const itemVal = item.v || 0;

            let pct = 0;
            if (isPiecesOnly) {
                pct = totalPieces > 0 ? ((itemQty / totalPieces) * 100) : 0;
            } else {
                pct = totalRevenue > 0 ? ((itemVal / totalRevenue) * 100) : 0;
            }

            const posBadgeClass = pos === 1 ? 'pos-1' : (pos === 2 ? 'pos-2' : (pos === 3 ? 'pos-3' : 'pos-default'));

            // Bloco de valor / quantidade da direita
            let rightValueHTML = '';
            if (isPiecesOnly) {
                rightValueHTML = `<span class="ranking-item-value font-mono"><i class='bx bx-package' style="font-size:0.85em; opacity:0.8;"></i> ${numberFormatter.format(itemQty)} pçs</span>`;
            } else if (isBoth) {
                rightValueHTML = `
                    <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 2px;">
                        <span class="ranking-item-value">${formatBRL(itemVal)}</span>
                        <span class="font-mono" style="color: #a5b4fc; font-size: 0.74rem; font-weight: 600;"><i class='bx bx-package' style="font-size:0.8em;"></i> ${numberFormatter.format(itemQty)} pçs</span>
                    </div>
                `;
            } else {
                rightValueHTML = `<span class="ranking-item-value">${formatBRL(itemVal)}</span>`;
            }

            const nfClickAttr = isNfList ? `onclick="window.openNfItemsModal('${escapeHTML(item.rawNf || item.name)}', '${escapeHTML(item.fantasia || '')}', '${escapeHTML(item.date || '')}')" title="Clique para ver os produtos, fotos, quantidades e valores desta nota/pedido"` : '';
            const nfClass = isNfList ? 'nf-clickable' : '';

            html += `
                <div class="ranking-row-item ${nfClass}" ${nfClickAttr}>
                    <div class="ranking-row-top">
                        <div class="ranking-item-left">
                            <span class="ranking-pos-badge ${posBadgeClass}">${pos}º</span>
                            ${isProduct ? renderProductThumbHTML(item) : ''}
                            <div class="ranking-item-info">
                                <span class="ranking-item-name" style="${isNfList ? 'color: #60a5fa; cursor: pointer;' : ''}" title="${escapeHTML(item.name)}">${isNfList ? `<i class='bx bx-receipt' style="font-size:0.9em; vertical-align:middle; margin-right:2px;"></i>` : ''}${escapeHTML(item.name)}</span>
                                ${item.sub ? `<div class="ranking-item-sub" style="display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin-top: 3px;">${item.sub}</div>` : ''}
                            </div>
                        </div>
                        <div class="ranking-item-right">
                            ${rightValueHTML}
                            <span class="ranking-item-pct">${pct.toFixed(1)}%</span>
                        </div>
                    </div>
                    <div class="ranking-progress-bar">
                        <div class="ranking-progress-fill ${(currentDatasetType === 'extrato' ? 'progress-extrato' : '')}" style="width: ${Math.min(pct * 2.5, 100)}%;"></div>
                    </div>
                </div>
            `;
        });
        html += '</div>';

        // Botões dinâmicos de expandir ou recolher
        if (rankingDisplayLimit !== 'all' && items.length > limit) {
            html += `
                <div style="text-align: center; padding-top: 0.6rem; margin-top: 0.4rem; border-top: 1px dashed rgba(255, 255, 255, 0.08);">
                    <button type="button" class="btn-ranking-toggle" onclick="setRankingLimit('all')">
                        <i class='bx bx-expand-vertical'></i> Mostrar todos (${items.length} registros)
                    </button>
                </div>
            `;
        } else if (rankingDisplayLimit === 'all' && items.length > 10) {
            html += `
                <div style="text-align: center; padding-top: 0.6rem; margin-top: 0.4rem; border-top: 1px dashed rgba(255, 255, 255, 0.08);">
                    <button type="button" class="btn-ranking-toggle" onclick="setRankingLimit(10)">
                        <i class='bx bx-collapse-vertical'></i> Recolher p/ Top 10
                    </button>
                </div>
            `;
        }

        return html;
    }

    function renderTopClients(data, clientsMap, totalRevenue, totalPieces = 0) {
        const container = document.getElementById('ranking-clients-container');
        if (!container) return;

        const clientTotals = {};
        data.forEach(item => {
            const clientMatch = resolveClientForItem(item, clientsMap);
            const rawCnpj = item.c || (clientMatch && clientMatch['CNPJ']) || '';
            const cleanC = cleanDigits(rawCnpj);
            const cnpj = cleanC ? cleanC.padStart(14, '0') : '';
            const key = cnpj || (item.cli ? `CLI_${item.cli}` : (item.f || 'Cliente sem nome'));

            const fantasia = (clientMatch && (clientMatch['FANTASIA'] || clientMatch['NOME FANTASIA'])) 
                ? (clientMatch['FANTASIA'] || clientMatch['NOME FANTASIA']) 
                : (item.f || item.z || 'Cliente s/ Cadastro');

            const razao = (clientMatch && (clientMatch['RAZAO SOCIAL'] || clientMatch['RAZÃO SOCIAL'])) 
                ? (clientMatch['RAZAO SOCIAL'] || clientMatch['RAZÃO SOCIAL']) 
                : (item.z || '');

            const cidadeUf = (clientMatch && clientMatch['CIDADE'])
                ? `${clientMatch['CIDADE']}/${clientMatch['ESTADO'] || ''}`
                : (item.cid || (cnpj ? formatCNPJMask(cnpj) : (item.cli ? `Cód: ${item.cli}` : '')));

            const subParts = [];
            if (razao && razao.trim().toUpperCase() !== fantasia.trim().toUpperCase()) {
                subParts.push(razao.trim());
            }
            if (cidadeUf) subParts.push(cidadeUf);

            if (!clientTotals[key]) {
                clientTotals[key] = {
                    name: fantasia,
                    sub: subParts.join(' • '),
                    v: 0,
                    q: 0
                };
            }
            const itemV = (item.v !== undefined && item.v !== null) ? item.v : ((item.vg !== undefined && item.vg !== null) ? item.vg : 0);
            clientTotals[key].v += itemV;
            clientTotals[key].q += (item.q || 0);
        });

        const sorted = Object.values(clientTotals).sort((a, b) => {
            return currentKpiDisplayMode === 'pieces' ? (b.q - a.q) : (b.v - a.v);
        });
        container.innerHTML = renderRankingListHTML(sorted, totalRevenue, 'Cliente', totalPieces);
    }

    function renderTopNetworks(data, clientsMap, totalRevenue, totalPieces = 0) {
        const container = document.getElementById('ranking-networks-container');
        if (!container) return;

        const networkTotals = {};
        data.forEach(item => {
            const clientMatch = resolveClientForItem(item, clientsMap);
            // TOP 10 REDES: consolidado pelo campo GRUPO
            let grupo = (clientMatch && clientMatch['GRUPO']) 
                ? clientMatch['GRUPO'].trim() 
                : (item.g || item.r || item.f || 'Sem Grupo');

            if (!grupo || grupo === 'None' || grupo === '-') grupo = 'Sem Grupo';

            if (!networkTotals[grupo]) {
                networkTotals[grupo] = {
                    name: grupo,
                    sub: '',
                    v: 0,
                    q: 0,
                    count: 0
                };
            }
            networkTotals[grupo].v += (item.v || 0);
            networkTotals[grupo].q += (item.q || 0);
            networkTotals[grupo].count += 1;
        });

        const sorted = Object.values(networkTotals).sort((a, b) => {
            return currentKpiDisplayMode === 'pieces' ? (b.q - a.q) : (b.v - a.v);
        }).map(it => {
            it.sub = `${numberFormatter.format(it.count)} notas / lanç.`;
            return it;
        });

        container.innerHTML = renderRankingListHTML(sorted, totalRevenue, 'Rede (Grupo)', totalPieces);
    }

    function renderTopGroups(data, clientsMap, totalRevenue, totalPieces = 0) {
        const container = document.getElementById('ranking-groups-container');
        if (!container) return;

        const groupTotals = {};
        data.forEach(item => {
            const clientMatch = resolveClientForItem(item, clientsMap);
            // TOP 10 GRUPOS: consolidado pelo campo GRUPO REAL
            let grupoReal = (clientMatch && clientMatch['GRUPO REAL']) 
                ? clientMatch['GRUPO REAL'].trim() 
                : (item.gr || (clientMatch && clientMatch['GRUPO']) || item.g || item.r || 'Sem Grupo Real');

            if (!grupoReal || grupoReal === 'None' || grupoReal === '-') grupoReal = 'Sem Grupo Real';

            if (!groupTotals[grupoReal]) {
                groupTotals[grupoReal] = {
                    name: grupoReal,
                    sub: '',
                    v: 0,
                    q: 0,
                    count: 0
                };
            }
            groupTotals[grupoReal].v += (item.v || 0);
            groupTotals[grupoReal].q += (item.q || 0);
            groupTotals[grupoReal].count += 1;
        });

        const sorted = Object.values(groupTotals).sort((a, b) => {
            return currentKpiDisplayMode === 'pieces' ? (b.q - a.q) : (b.v - a.v);
        }).map(it => {
            it.sub = `${numberFormatter.format(it.count)} notas / lanç.`;
            return it;
        });

        container.innerHTML = renderRankingListHTML(sorted, totalRevenue, 'Grupo Real', totalPieces);
    }

    // TOP 10 PRODUTOS: referências mais vendidas
    function renderTopProducts(data, totalRevenue, totalPieces = 0) {
        const container = document.getElementById('ranking-products-container');
        if (!container) return;

        const isSkuMode = (stdProductGroupMode === 'sku');
        const prodTotals = {};
        data.forEach(item => {
            const pCode = (item.p || '').trim();
            const pDesc = (item.desc || '').trim();
            const pCor = (item.cor || '').toString().trim();
            const pCorUpper = pCor.toUpperCase();
            const key = isSkuMode
                ? `${pCode || 'SEM_REF'}___${pCorUpper || 'UNICA'}`
                : (pCode || pDesc || 'Sem Referência');

            if (!prodTotals[key]) {
                prodTotals[key] = {
                    code: pCode,
                    desc: pDesc,
                    cor: isSkuMode ? pCor : '',
                    name: pDesc || pCode || 'Produto sem descrição',
                    colors: {},
                    q: 0,
                    v: 0
                };
            }
            prodTotals[key].v += (item.v || 0);
            prodTotals[key].q += (item.q || 0);
            if (pCor) {
                prodTotals[key].colors[pCor] = (prodTotals[key].colors[pCor] || 0) + (item.q || 1);
            }
        });

        const sorted = Object.values(prodTotals).sort((a, b) => {
            return currentKpiDisplayMode === 'pieces' ? (b.q - a.q) : (b.v - a.v);
        }).map(it => {
            const parts = [];
            if (isSkuMode) {
                if (it.code) parts.push(it.code);
                if (it.cor) {
                    parts.push(`Cor: ${it.cor}`);
                } else {
                    const colorEntries = Object.entries(it.colors || {});
                    if (colorEntries.length > 0) {
                        colorEntries.sort((a, b) => b[1] - a[1]);
                        it.cor = colorEntries[0][0];
                        parts.push(`Cor: ${it.cor}`);
                    }
                }
            } else {
                let primaryCor = '';
                const colorEntries = Object.entries(it.colors || {});
                if (colorEntries.length > 0) {
                    colorEntries.sort((a, b) => b[1] - a[1]);
                    primaryCor = colorEntries[0][0];
                    const numCores = colorEntries.length;
                    if (it.code) parts.push(it.code);
                    parts.push(`${numCores} ${numCores === 1 ? 'cor' : 'cores'}`);
                } else {
                    if (it.code) parts.push(it.code);
                }
                it.cor = primaryCor;
            }
            const badges = [];
            if (parts.length > 0) {
                badges.push(`<span style="color: #94a3b8; font-size: 0.74rem;">${escapeHTML(parts.join(' \u2022 '))}</span>`);
            }

            if (it.prazo) {
                badges.push(`<span class="badge-prazo" style="background: rgba(59, 130, 246, 0.15); color: #93c5fd; border: 1px solid rgba(59, 130, 246, 0.35); border-radius: 4px; padding: 1px 6px; font-size: 0.72rem; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i class='bx bx-time'></i> Prazo: ${escapeHTML(it.prazo)}</span>`);
            }
            if (it.desconto > 0) {
                badges.push(`<span class="badge-desconto" style="background: rgba(245, 158, 11, 0.15); color: #fcd34d; border: 1px solid rgba(245, 158, 11, 0.35); border-radius: 4px; padding: 1px 6px; font-size: 0.72rem; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i class='bx bx-purchase-tag'></i> Desc: ${it.desconto}%</span>`);
            }
            if (it.qe > 0) {
                badges.push(`<span class="badge-embalado" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.35); border-radius: 4px; padding: 1px 6px; font-size: 0.72rem; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i class='bx bx-package'></i> Emb: ${it.qe} pçs</span>`);
            }
            if (it.qc > 0) {
                badges.push(`<span class="badge-cancelado" style="background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.35); border-radius: 4px; padding: 1px 6px; font-size: 0.72rem; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i class='bx bx-x-circle'></i> Canc: ${it.qc} pçs</span>`);
            }
            it.sub = badges.join(' ');
            return it;
        });

        container.innerHTML = renderRankingListHTML(sorted, totalRevenue, 'Produto', totalPieces, true);
    }

    // TOP 10 SUB-GRUPOS: modelos e linhas mais vendidos
    function renderTopSubGroups(data, totalRevenue, totalPieces = 0) {
        const container = document.getElementById('ranking-subgroups-container');
        if (!container) return;

        const subTotals = {};
        data.forEach(item => {
            const subName = (item.sub || 'Não Definido').trim();
            if (!subTotals[subName]) {
                subTotals[subName] = {
                    name: subName,
                    q: 0,
                    totalCount: 0,
                    v: 0
                };
            }
            subTotals[subName].v += (item.v || 0);
            subTotals[subName].q += (item.q || 0);
            subTotals[subName].totalCount += 1;
        });

        const sorted = Object.values(subTotals).sort((a, b) => {
            return currentKpiDisplayMode === 'pieces' ? (b.q - a.q) : (b.v - a.v);
        }).map(it => {
            it.sub = `${numberFormatter.format(it.totalCount)} lançamentos`;
            return it;
        });

        container.innerHTML = renderRankingListHTML(sorted, totalRevenue, 'Grupo Produto', totalPieces);
    }

    // TOP CLASSE PRODUTO: volume por divisão (Headwear, Apparel, etc.)
    function renderTopClasses(data, totalRevenue, totalPieces = 0) {
        const container = document.getElementById('ranking-classes-container');
        if (!container) return;

        const classTotals = {};
        data.forEach(item => {
            const className = (item.cl || 'Outros').trim();
            if (!classTotals[className]) {
                classTotals[className] = {
                    name: className,
                    q: 0,
                    v: 0
                };
            }
            classTotals[className].v += (item.v || 0);
            classTotals[className].q += (item.q || 0);
        });

        const sorted = Object.values(classTotals).sort((a, b) => {
            return currentKpiDisplayMode === 'pieces' ? (b.q - a.q) : (b.v - a.v);
        });

        container.innerHTML = renderRankingListHTML(sorted, totalRevenue, 'Classe Produto', totalPieces);
    }

    let compRankingNfMode = 'billing'; // 'billing' (Notas Fiscais faturadas) ou 'extrato' (Pedidos em carteira)
    window.setCompRankingNfMode = function(mode) {
        compRankingNfMode = mode;
        const clientsMap = (typeof buildClientsMap === 'function') ? buildClientsMap() : {};
        const totalRevenue = billingFilteredData.reduce((acc, curr) => acc + (curr.v || 0), 0);
        const totalPieces = billingFilteredData.reduce((acc, curr) => acc + (curr.q || 0), 0);
        renderTopNFs(billingFilteredData, clientsMap, totalRevenue, totalPieces);
    };

    // TOP NOTAS FISCAIS / PEDIDOS EM CARTEIRA
    function renderTopNFs(data, clientsMap, totalRevenue, totalPieces = 0) {
        const container = document.getElementById('ranking-nfs-container');
        const overviewContainer = document.getElementById('ranking-nfs-overview-container');
        if (!container && !overviewContainer) return;

        const isComparison = (currentDatasetType === 'comparison');
        let isExtrato = (currentDatasetType === 'extrato');

        // Controles de alternancia no modo confronto
        const toggleEl = document.getElementById('comp-ranking-nf-toggle');
        const toggleOvEl = document.getElementById('comp-ranking-nf-toggle-overview');
        [toggleEl, toggleOvEl].forEach(t => {
            if (t) t.style.display = isComparison ? 'inline-flex' : 'none';
        });

        if (isComparison) {
            isExtrato = (compRankingNfMode === 'extrato');
            const btnFat = document.getElementById('btn-comp-nf-mode-fat');
            const btnExt = document.getElementById('btn-comp-nf-mode-ext');
            const btnFatOv = document.getElementById('btn-comp-nf-mode-fat-ov');
            const btnExtOv = document.getElementById('btn-comp-nf-mode-ext-ov');
            if (btnFat) btnFat.classList.toggle('active', !isExtrato);
            if (btnExt) btnExt.classList.toggle('active', isExtrato);
            if (btnFatOv) btnFatOv.classList.toggle('active', !isExtrato);
            if (btnExtOv) btnExtOv.classList.toggle('active', isExtrato);
        }

        let activeData = [];
        if (isComparison) {
            if (isExtrato) {
                activeData = (lastCompFilteredExtrato && lastCompFilteredExtrato.length > 0)
                    ? lastCompFilteredExtrato
                    : data.filter(it => it.status !== undefined);
            } else {
                activeData = (lastCompFilteredBilling && lastCompFilteredBilling.length > 0)
                    ? lastCompFilteredBilling
                    : data.filter(it => it.status === undefined);
            }
        } else if (isExtrato) {
            activeData = data.filter(it => it.status !== undefined); if (activeData.length === 0) activeData = data;
        } else {
            // Em modo Faturamento: garante que NENHUM pedido a entregar entre
            activeData = (lastCompFilteredBilling && lastCompFilteredBilling.length > 0)
                ? lastCompFilteredBilling
                : data.filter(it => it.status === undefined);
            if (activeData.length === 0 && Array.isArray(data) && data.length > 0) {
                activeData = data;
            }
        }

        const defaultName = isExtrato ? 'Sem N\u00FAmero de Pedido' : 'Sem N\u00FAmero de NF';
        const prefixName = isExtrato ? 'Pedido ' : 'NF ';
        const titleTextEl = document.getElementById('ranking-nfs-title-text');
        const titleTextOverviewEl = document.getElementById('ranking-nfs-overview-title-text');
        const iconEl = document.getElementById('ranking-nfs-icon');
        const iconOverviewEl = document.getElementById('ranking-nfs-overview-icon');
        const badgeEl = document.getElementById('ranking-nfs-badge');
        const badgeOverviewEl = document.getElementById('ranking-nfs-overview-badge');
        const prodSubEl = document.getElementById('products-ranking-subtitle');

        const titleText = isExtrato ? 'Pedidos em Carteira' : 'Notas Fiscais';
        if (titleTextEl) titleTextEl.textContent = titleText;
        if (titleTextOverviewEl) titleTextOverviewEl.textContent = titleText;

        if (iconEl) iconEl.className = isExtrato ? 'bx bx-package' : 'bx bx-receipt';
        if (iconOverviewEl) iconOverviewEl.className = isExtrato ? 'bx bx-package' : 'bx bx-receipt';

        const badgeText = isExtrato ? 'A Entregar' : 'Faturamento';
        const badgeBg = isExtrato ? 'rgba(59, 130, 246, 0.15)' : 'rgba(16, 185, 129, 0.15)';
        const badgeColor = isExtrato ? '#60a5fa' : '#34d399';
        const badgeBorder = isExtrato ? 'rgba(59, 130, 246, 0.3)' : 'rgba(16, 185, 129, 0.3)';

        [badgeEl, badgeOverviewEl].forEach(b => {
            if (b) {
                b.textContent = badgeText;
                b.style.background = badgeBg;
                b.style.color = badgeColor;
                b.style.borderColor = badgeBorder;
            }
        });

        if (prodSubEl) {
            prodSubEl.textContent = isExtrato ? "Refer\u00EAncias mais vendidas, modelos, divis\u00F5es e maiores pedidos em carteira" : "Refer\u00EAncias mais vendidas, modelos, divis\u00F5es e maiores notas fiscais emitidas";
        }

        const nfTotals = {};

        activeData.forEach(item => {
            let nfNum = '';
            if (isExtrato) {
                nfNum = (item.ped || item.pedido || item.nf || '').toString().trim();
                if (/programad/i.test(nfNum) || !/\d/.test(nfNum)) nfNum = '';
            } else {
                nfNum = getCleanNfNumber(item) || (item.nf || '').trim();
                if (!isCleanValidNf(nfNum)) {
                    nfNum = '';
                }
            }

            const key = nfNum ? (prefixName + nfNum) : ('DOC_' + (item.d || '') + '_' + (item.f || '') + '_' + Math.random());

            if (!nfTotals[key]) {
                const clientMatch = resolveClientForItem(item, clientsMap);
                const fantasia = (clientMatch && (clientMatch['FANTASIA'] || clientMatch['NOME FANTASIA'])) 
                    ? (clientMatch['FANTASIA'] || clientMatch['NOME FANTASIA']) 
                    : (item.f || item.z || 'Cliente');

                let itPed = (item.ped || '').toString().trim();
                let itPedExt = (item.pedExt || '').toString().trim();
                if (!itPed && nfNum) {
                    const pInfo = getPedidoInfoForNf(nfNum);
                    if (pInfo) {
                        itPed = pInfo.ped || '';
                        itPedExt = pInfo.pedExt || '';
                    }
                }
                if (itPed && !itPedExt) {
                    itPedExt = getPedidoExtForPed(itPed);
                }

                nfTotals[key] = {
                    ped: itPed,
                    pedExt: itPedExt,
                    name: nfNum ? (prefixName + nfNum) : (isExtrato ? 'Pedido s/ Número' : 'NF s/ Número'),
                    rawNf: nfNum,
                    date: item.d || '-',
                    fantasia: fantasia,
                    prazo: item.prazo || '',
                    desconto: item.desconto || 0,
                    qc: 0,
                    vc: 0,
                    qe: 0,
                    ve: 0,
                    q: 0,
                    v: 0
                };
            }
            const itemV = (item.v !== undefined && item.v !== null) ? item.v : ((item.vg !== undefined && item.vg !== null) ? item.vg : 0);
            nfTotals[key].v += itemV;
            nfTotals[key].q += (item.q || 0);
            nfTotals[key].qc += (item.qc || 0);
            nfTotals[key].vc += (item.vc || 0);
            nfTotals[key].qe += (item.qe || 0);
            nfTotals[key].ve += (item.ve || 0);
            if (!nfTotals[key].prazo && item.prazo) nfTotals[key].prazo = item.prazo;
            if (!nfTotals[key].desconto && item.desconto) nfTotals[key].desconto = item.desconto;
            if ((!nfTotals[key].date || nfTotals[key].date === '-') && item.d) {
                nfTotals[key].date = item.d;
            }
        });

        const activeRevenue = activeData.reduce((acc, curr) => acc + ((curr.v !== undefined && curr.v !== null) ? curr.v : ((curr.vg !== undefined && curr.vg !== null) ? curr.vg : 0)), 0);
        const activePieces = activeData.reduce((acc, curr) => acc + (curr.q || 0), 0);

        const sorted = Object.values(nfTotals).sort((a, b) => {
            return currentKpiDisplayMode === 'pieces' ? (b.q - a.q) : (b.v - a.v);
        }).map(it => {
            const parts = [];
            if (it.date && it.date !== '-') parts.push(it.date);
            if (it.fantasia && it.fantasia !== 'Cliente' && it.fantasia !== 'Cliente s/ Cadastro') parts.push(it.fantasia);
            const badges = [];
            if (parts.length > 0) {
                badges.push('<span style="color: #94a3b8; font-size: 0.74rem;">' + escapeHTML(parts.join(' \u2022 ')) + '</span>');
            }
            if (isExtrato) {
                if (it.pedExt) {
                    badges.push('<span class="badge-ped-ext" title="Pedido Externo: ' + escapeHTML(it.pedExt) + '"><i class=\'bx bx-link-external\'></i> Ext: ' + escapeHTML(it.pedExt) + '</span>');
                }
            } else {
                if (it.ped) {
                    const extLabel = it.pedExt ? (' &bull; Ext: ' + escapeHTML(it.pedExt)) : '';
                    badges.push('<span class="badge-ped-link" title="Pedido Interno: ' + escapeHTML(it.ped) + (it.pedExt ? ' | Pedido Externo: ' + escapeHTML(it.pedExt) : '') + '"><i class=\'bx bx-purchase-tag\'></i> Ped: ' + escapeHTML(it.ped) + extLabel + '</span>');
                }
            }
            if (it.prazo) {
                badges.push('<span class="badge-prazo" style="background: rgba(59, 130, 246, 0.15); color: #93c5fd; border: 1px solid rgba(59, 130, 246, 0.35); border-radius: 4px; padding: 1px 6px; font-size: 0.72rem; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i class=\'bx bx-time\'></i> Prazo: ' + escapeHTML(it.prazo) + '</span>');
            }
            if (it.desconto > 0) {
                badges.push('<span class="badge-desconto" style="background: rgba(245, 158, 11, 0.15); color: #fcd34d; border: 1px solid rgba(245, 158, 11, 0.35); border-radius: 4px; padding: 1px 6px; font-size: 0.72rem; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i class=\'bx bx-purchase-tag\'></i> Desc: ' + it.desconto + '%</span>');
            }
            if (it.qe > 0) {
                badges.push('<span class="badge-embalado" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.35); border-radius: 4px; padding: 1px 6px; font-size: 0.72rem; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i class=\'bx bx-package\'></i> Emb: ' + it.qe + ' p\u00E7s</span>');
            }
            if (it.qc > 0) {
                badges.push('<span class="badge-cancelado" style="background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.35); border-radius: 4px; padding: 1px 6px; font-size: 0.72rem; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i class=\'bx bx-x-circle\'></i> Canc: ' + it.qc + ' p\u00E7s</span>');
            }
            it.sub = badges.join(' ');
            return it;
        });

        const rankNameLabel = isExtrato ? 'Pedido' : 'Nota Fiscal';
        const html = renderRankingListHTML(sorted, activeRevenue, rankNameLabel, activePieces);
        if (container) container.innerHTML = html;
        if (overviewContainer) overviewContainer.innerHTML = html;
    }

        // 4. SEÇÃO DE AUDITORIA (CNPJs / CLIENTES NÃO VINCULADOS)
    // --------------------------------------------------------------------------
    function renderAuditSection(data, clientsMap) {
        const sectionEl = document.getElementById('indicators-audit-section');
        const countBadge = document.getElementById('audit-count-badge');
        const tableContainer = document.getElementById('audit-table-container');
        if (!sectionEl || !tableContainer) return;

        const isExtrato = (currentDatasetType === 'extrato');
        const captionEl = document.getElementById('audit-summary-caption');
        if (captionEl) {
            captionEl.textContent = isExtrato
                ? 'Alguns pedidos em booking foram identificados mas seus CNPJs ainda não constam na lista central de clientes.'
                : 'Alguns faturamentos foram contabilizados mas seus CNPJs ainda não constam na lista central de clientes.';
        }

        const unlinkedMap = {};
        data.forEach(item => {
            const clientMatch = resolveClientForItem(item, clientsMap);
            if (!clientMatch) {
                const key = item.c || (item.cli ? `CLI_${item.cli}` : item.f);
                if (!unlinkedMap[key]) {
                    unlinkedMap[key] = {
                        cnpj: item.c || '',
                        clifor: item.cli || '',
                        fantasia: item.f || '-',
                        razao: item.z || '-',
                        cidade: item.cid || '-',
                        v: 0
                    };
                }
                unlinkedMap[key].v += (item.v || 0);
            }
        });

        const unlinkedList = Object.values(unlinkedMap).sort((a, b) => b.v - a.v);

        if (unlinkedList.length === 0) {
            sectionEl.style.display = 'none';
    
        }

        sectionEl.style.display = 'block';
        if (countBadge) countBadge.textContent = `${unlinkedList.length} clientes pendentes`;

        const columnTitle = isExtrato ? 'Total em Booking' : 'Total Faturado';
        let tableHtml = `
            <table class="audit-table">
                <thead>
                    <tr>
                        <th>CNPJ</th>
                        <th style="width: 100px;">Cód. New Era</th>
                        <th>Nome Fantasia (Relatório)</th>
                        <th>Razão Social</th>
                        <th style="text-align: right;">${columnTitle}</th>
                        <th style="text-align: center; width: 130px;">Ação</th>
                    </tr>
                </thead>
                <tbody>
        `;

        unlinkedList.forEach(u => {
            tableHtml += `
                <tr>
                    <td class="font-mono text-warning" style="font-weight: 600;">${formatCNPJMask(u.cnpj)}</td>
                    <td class="font-mono" style="font-size: 0.8rem; color: var(--text-secondary);">${escapeHTML(u.clifor || '-')}</td>
                    <td style="font-weight: 600; color: var(--text-primary);">${escapeHTML(u.fantasia)}</td>
                    <td style="font-size: 0.8rem; color: var(--text-secondary);">${escapeHTML(u.razao)}</td>
                    <td style="text-align: right; font-weight: 600; color: #10b981;">${formatBRL(u.v)}</td>
                    <td style="text-align: center;">
                        <button type="button" class="btn-audit-add" onclick="quickRegisterUnlinkedClient('${escapeHTML(u.cnpj)}', '${escapeHTML(u.fantasia)}', '${escapeHTML(u.razao)}', '${escapeHTML(u.cidade)}', '${escapeHTML(u.clifor)}')" title="Cadastrar este cliente na base central com busca automática de CNPJ">
                            <i class='bx bx-user-plus'></i> Cadastrar
                        </button>
                    </td>
                </tr>
            `;
        });

        tableHtml += `</tbody></table>`;
        tableContainer.innerHTML = tableHtml;
    }

    function formatCNPJMask(val) {
        if (!val || val.length !== 14) return val || '-';
        return val.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    }

    window.toggleAuditDetails = function() {
        const body = document.getElementById('audit-details-body');
        const chevron = document.getElementById('audit-chevron');
        if (!body) return;

        const isHidden = body.style.display === 'none';
        body.style.display = isHidden ? 'block' : 'none';
        if (chevron) {
            chevron.className = isHidden ? 'bx bx-chevron-up' : 'bx bx-chevron-down';
        }
    };

    window.quickRegisterUnlinkedClient = function(cnpj, fantasia, razao, cidade, clifor) {
        if (typeof openNewClientModal === 'function') {
            openNewClientModal();
            setTimeout(() => {
                const elCnpj = document.getElementById('cfm-cnpj');
                const elFantasia = document.getElementById('cfm-fantasia');
                const elRazao = document.getElementById('cfm-razao');
                const elCidade = document.getElementById('cfm-cidade');
                const elCodNe = document.getElementById('cfm-cod-new-era');
                if (elCnpj) elCnpj.value = window.formatCNPJ ? window.formatCNPJ(cnpj) : formatCNPJMask(cnpj);
                if (elFantasia) elFantasia.value = fantasia !== '-' ? fantasia.toUpperCase() : '';
                if (elRazao) elRazao.value = razao !== '-' ? razao.toUpperCase() : '';
                if (elCidade) elCidade.value = cidade !== '-' ? cidade.toUpperCase() : '';
                if (elCodNe && clifor) elCodNe.value = clifor.toUpperCase();

                // Ativa a marca NEW ERA por padrão
                const toggleBtn = document.querySelector('.cfm-brand-toggle-btn[data-brand="NEW ERA"]');
                if (toggleBtn && !toggleBtn.classList.contains('active')) {
                    toggleBtn.click();
                }

                // Dispara busca automática do CNPJ se for válido
                if (cnpj && cnpj.length === 14 && typeof window.lookupCnpjData === 'function') {
                    window.lookupCnpjData();
                }
            }, 120);
        }
    };

    // --------------------------------------------------------------------------
    // 5. IMPORTAÇÃO E EXPORTAÇÃO EXCEL
    // --------------------------------------------------------------------------
    window.handleUploadBillingExcel = function(event) {
        if (currentDatasetType === 'comparison') {
            window.showNotification('Para importar uma planilha, selecione antes a aba "Saldo" (pedidos a entregar) ou "Faturamento" (histórico faturado).', 'warning');
            if (event && event.target) event.target.value = '';
            return;
        }
        const file = event.target.files[0];
        if (!file) return;

        if (!window.XLSX) {
            window.showNotification('Biblioteca Excel não carregada.', 'error');
            if (event && event.target) event.target.value = '';
            return;
        }

        const reader = new FileReader();
        reader.onload = async function(e) {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });

                const sheetName = workbook.SheetNames.includes('DADOS') ? 'DADOS' : workbook.SheetNames[0];
                const worksheet = workbook.Sheets[sheetName];
                const rawJson = XLSX.utils.sheet_to_json(worksheet, { defval: null });

                if (!rawJson || rawJson.length === 0) {
                    window.showNotification('A planilha importada está vazia ou ilegível.', 'error');
            
                }

                // Mapeamento dinâmico e inteligente das colunas
                const firstRow = rawJson[0];
                const keys = Object.keys(firstRow);
                const findKey = (name) => keys.find(k => k.toLowerCase().includes(name.toLowerCase()));
                const isExtrato = !!(findKey('data entrega') || findKey('valor entregar') || findKey('qtde entregar'));

                const parseExcelNumber = (raw) => {
                    if (raw === null || raw === undefined || raw === '') return 0;
                    if (typeof raw === 'number') return isNaN(raw) ? 0 : raw;
                    let s = String(raw).trim().replace(/[R$\s]/g, '');
                    if (s.includes(',') && s.includes('.')) {
                        if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
                            s = s.replace(/\./g, '').replace(',', '.');
                        } else {
                            s = s.replace(/,/g, '');
                        }
                    } else if (s.includes(',')) {
                        s = s.replace(',', '.');
                    }
                    const n = parseFloat(s);
                    return isNaN(n) ? 0 : n;
                };

                const kCnpj = findKey('cnpj/cpf') || findKey('cnpj') || findKey('cpf');
                const kClifor = findKey('código (clifor)') || findKey('clifor') || findKey('código') || findKey('codigo');
                const kFantasia = findKey('nome fantasia') || findKey('fantasia') || findKey('cliente');
                const kRede = findKey('nome da rede') || findKey('rede');
                const kRazao = findKey('razão social') || findKey('razao social') || findKey('raz');
                const kCidade = findKey('cidade') || findKey('munic');

                // Prioridade: Data Entrega (Extrato de Pedidos) ou Emissão (Faturamento)
                const kData = isExtrato
                    ? (findKey('data entrega') || findKey('entrega') || findKey('emiss') || findKey('data'))
                    : (keys.find(k => k.trim().toLowerCase() === 'emissão' || k.trim().toLowerCase() === 'emissao') || findKey('emiss') || findKey('data'));

                // Prioridade: Qtde Entregar sobre Qtde genérica
                const kQtde = findKey('qtde entregar') || findKey('qtd entregar') || keys.find(k => k.trim().toLowerCase() === 'qtde' || k.trim().toLowerCase() === 'qtd') || findKey('qtde') || findKey('qtd') || findKey('quantidade');

                // Valor Principal: NUNCA usar Valor Net (Coluna Z) — usar Valor Entregar (Saldo) ou Valor Total (Coluna AH no Faturamento)
                const kValorPrincipal = isExtrato
                    ? (findKey('valor entregar')
                        || keys.find(k => k.trim().toLowerCase() === 'valor total')
                        || findKey('valor total')
                        || findKey('valor gross')
                        || findKey('valor bruto'))
                    : (keys.find(k => k.trim().toLowerCase() === 'valor total')
                        || findKey('valor total')
                        || keys.find(k => k.trim().toLowerCase() === 'valor gross')
                        || findKey('valor gross')
                        || findKey('valor bruto')
                        || keys.find(k => {
                            const lk = k.trim().toLowerCase();
                            return lk.includes('valor')
                                && !lk.includes('net')
                                && !lk.includes('líquido')
                                && !lk.includes('liquido')
                                && !lk.includes('desconto')
                                && !lk.includes('cancelad')
                                && !lk.includes('embalad')
                                && !lk.includes('comiss');
                        }));

                // Pedido ou Nota Fiscal
                const cleanColKeys = keys.filter(k => {
                    const lk = k.toLowerCase();
                    return !lk.includes('tipo') && !lk.includes('natureza') && !lk.includes('programa') && !lk.includes('operac');
                });
                const kPedido = keys.find(k => k.trim().toLowerCase() === 'pedido')
                    || keys.find(k => k.trim().toLowerCase() === 'número pedido' || k.trim().toLowerCase() === 'numero pedido');
                const kPedidoExt = keys.find(k => k.trim().toLowerCase() === 'pedido externo') || findKey('pedido externo');
                const kPedidoCli = keys.find(k => k.trim().toLowerCase() === 'pedido cliente') || findKey('pedido cliente');
                const kNota = isExtrato
                    ? (kPedido
                        || kPedidoCli
                        || cleanColKeys.find(k => k.toLowerCase().includes('pedido') || k.toLowerCase().includes('ordem'))
                        || cleanColKeys.find(k => k.toLowerCase().includes('nf') || k.toLowerCase().includes('nota')))
                    : (keys.find(k => k.trim().toLowerCase() === 'nota fiscal')
                        || keys.find(k => k.trim().toLowerCase() === 'nf')
                        || keys.find(k => k.trim().toLowerCase() === 'nota')
                        || keys.find(k => k.trim().toLowerCase() === 'numero nf' || k.trim().toLowerCase() === 'número nf')
                        || cleanColKeys.find(k => k.toLowerCase().includes('nota fiscal') || k.toLowerCase().includes('nf') || k.toLowerCase().includes('nota'))
                        || cleanColKeys.find(k => k.toLowerCase().includes('pedido')));

                const kAno = findKey('ano');
                const kMes = findKey('mês') || findKey('mes');

                // Prioriza o nome exato 'Produto' antes de 'Grupo Produto' ou 'Classe Produto'
                const kProd = keys.find(k => k.trim().toLowerCase() === 'produto') || findKey('referência') || findKey('referencia') || findKey('código produto') || findKey('produto');
                const kDesc = findKey('descri');
                const kCor = keys.find(k => k.trim().toLowerCase() === 'cor')
                    || keys.find(k => k.trim().toLowerCase() === 'variante')
                    || findKey('código cor')
                    || findKey('codigo cor')
                    || findKey('cod cor')
                    || findKey('código da cor')
                    || findKey('codigo da cor')
                    || findKey('variante cor')
                    || findKey('cor produto');

                // Sub-grupo: aceita 'grupo produto' ou 'sub-grupo'
                const kSub = findKey('grupo produto') || findKey('grupo de produto') || findKey('sub-grupo') || findKey('subgrupo') || findKey('sub grupo');
                const kClasse = findKey('classe produto') || findKey('classe') || findKey('divis');
                const kPrazo = findKey('condição de pgto') || findKey('condicao de pgto') || findKey('condição') || findKey('condicao') || findKey('pgto') || findKey('prazo') || findKey('pagamento');
                const kDesconto = findKey('% desconto') || findKey('desconto item') || findKey('desconto');
                const kQtdeCanc = findKey('qtde cancelada') || findKey('qtd cancelada') || findKey('cancelada');
                const kValCanc = findKey('valor cancelado') || findKey('val cancelado');
                const kQtdeEmb = findKey('qtde embalado') || findKey('qtd embalado') || findKey('embalado');
                const kValEmb = findKey('valor embalado') || findKey('val embalado');
                const kCorNome = findKey('nome cor') || findKey('descrição cor') || findKey('descricao cor') || findKey('cor desc');

                const parsed = [];
                rawJson.forEach(row => {
                    const rawTotal = kValorPrincipal ? row[kValorPrincipal] : null;
                    const rawValCanc = kValCanc ? row[kValCanc] : null;
                    const rawQtdeCanc = kQtdeCanc ? row[kQtdeCanc] : null;
                    const rawValEmb = kValEmb ? row[kValEmb] : null;
                    const rawQtdeEmb = kQtdeEmb ? row[kQtdeEmb] : null;

                    if (rawTotal == null && rawValCanc == null && rawQtdeCanc == null && rawValEmb == null && rawQtdeEmb == null) return;

                    const totalVal = parseExcelNumber(rawTotal);

                    let qCanc = (kQtdeCanc && row[kQtdeCanc]) ? (parseInt(row[kQtdeCanc], 10) || 0) : 0;
                    let vCanc = kValCanc ? parseExcelNumber(row[kValCanc]) : 0;
                    let qEmb = (kQtdeEmb && row[kQtdeEmb]) ? (parseInt(row[kQtdeEmb], 10) || 0) : 0;
                    let vEmb = kValEmb ? parseExcelNumber(row[kValEmb]) : 0;
                    let descVal = kDesconto ? parseExcelNumber(row[kDesconto]) : 0;
                    const prazoVal = (kPrazo && row[kPrazo]) ? String(row[kPrazo]).trim() : '';

                    if (totalVal === 0 && vCanc === 0 && qCanc === 0 && vEmb === 0 && qEmb === 0) return;

                    let itemStatus = 'A Entregar';
                    if (totalVal <= 0 && (!kQtde || !row[kQtde] || parseInt(row[kQtde], 10) <= 0)) {
                        if (vCanc > 0 || qCanc > 0) itemStatus = 'Cancelado';
                        else if (vEmb > 0 || qEmb > 0) itemStatus = 'Embalado';
                    } else if (vEmb > 0 || qEmb > 0) {
                        itemStatus = 'Embalado';
                    }

                    const cleanC = kCnpj ? cleanDigits(row[kCnpj]).padStart(14, '0') : '';

                    // Data normalizada e extração automática de ano e mês
                    let emissStr = '';
                    let anoVal = 0;
                    let mesVal = 0;
                    const rawDate = kData ? row[kData] : null;
                    if (rawDate) {
                        if (typeof rawDate === 'number') {
                            const dObj = new Date(Math.round((rawDate - 25569) * 86400 * 1000));
                            emissStr = `${dObj.getDate().toString().padStart(2,'0')}/${(dObj.getMonth()+1).toString().padStart(2,'0')}/${dObj.getFullYear()}`;
                            anoVal = dObj.getFullYear();
                            mesVal = dObj.getMonth() + 1;
                        } else {
                            const str = rawDate.toString().trim();
                            const datePart = str.split(' ')[0];
                            if (datePart.includes('/')) {
                                const p = datePart.split('/');
                                if (p.length === 3) {
                                    if (p[0].length === 4) {
                                        anoVal = parseInt(p[0], 10);
                                        mesVal = parseInt(p[1], 10);
                                        emissStr = `${p[2].padStart(2,'0')}/${p[1].padStart(2,'0')}/${p[0]}`;
                                    } else {
                                        anoVal = parseInt(p[2], 10);
                                        mesVal = parseInt(p[1], 10);
                                        emissStr = `${p[0].padStart(2,'0')}/${p[1].padStart(2,'0')}/${p[2]}`;
                                    }
                                }
                            } else if (datePart.includes('-')) {
                                const p = datePart.split('-');
                                if (p.length === 3) {
                                    if (p[0].length === 4) {
                                        anoVal = parseInt(p[0], 10);
                                        mesVal = parseInt(p[1], 10);
                                        emissStr = `${p[2].padStart(2,'0')}/${p[1].padStart(2,'0')}/${p[0]}`;
                                    }
                                }
                            } else {
                                emissStr = str.slice(0, 10);
                            }
                        }
                    }

                    if (kAno && row[kAno]) {
                        const pAno = parseInt(row[kAno], 10);
                        if (!isNaN(pAno) && pAno > 2000) anoVal = pAno;
                    }
                    if (kMes && row[kMes]) {
                        const pMes = parseInt(row[kMes], 10);
                        if (!isNaN(pMes) && pMes >= 1 && pMes <= 12) mesVal = pMes;
                    }

                    parsed.push({
                        cli: (kClifor && row[kClifor]) ? String(row[kClifor]).trim() : '',
                        c: cleanC,
                        f: (kFantasia && row[kFantasia]) ? String(row[kFantasia]).trim() : '',
                        r: (kRede && row[kRede]) ? String(row[kRede]).trim() : '',
                        z: (kRazao && row[kRazao]) ? String(row[kRazao]).trim() : '',
                        cid: (kCidade && row[kCidade]) ? String(row[kCidade]).trim() : '',
                        d: emissStr,
                        a: anoVal,
                        m: mesVal,
                        p: (kProd && row[kProd]) ? String(row[kProd]).trim() : '',
                        desc: (kDesc && row[kDesc]) ? String(row[kDesc]).trim() : '',
                        cor: (kCor && row[kCor]) ? String(row[kCor]).trim() : '',
                        sub: (kSub && row[kSub]) ? String(row[kSub]).trim() : '',
                        cl: (kClasse && row[kClasse]) ? String(row[kClasse]).trim() : '',
                        vg: Math.round(totalVal * 100) / 100,
                        v: Math.round(totalVal * 100) / 100,
                        q: (kQtde && row[kQtde]) ? (parseInt(row[kQtde], 10) || 0) : 0,
                        nf: (kNota && row[kNota]) ? String(row[kNota]).trim() : '',
                        ped: (kPedido && row[kPedido]) ? String(row[kPedido]).trim() : '',
                        pedExt: (kPedidoExt && row[kPedidoExt]) ? String(row[kPedidoExt]).trim() : '',
                        pedCli: (kPedidoCli && row[kPedidoCli]) ? String(row[kPedidoCli]).trim() : '',
                        prazo: prazoVal,
                        desconto: Math.round(descVal * 100) / 100,
                        qc: qCanc,
                        vc: Math.round(vCanc * 100) / 100,
                        qe: qEmb,
                        ve: Math.round(vEmb * 100) / 100,
                        corNome: (kCorNome && row[kCorNome]) ? String(row[kCorNome]).trim() : '',
                        status: itemStatus
                    });
                });

                if (parsed.length === 0) {
                    window.showNotification('Nenhum registro de faturamento ou pedido válido encontrado.', 'error');
                    return;
                }

                currentDatasetType = isExtrato ? 'extrato' : 'billing';
                localStorage.setItem('empresa_indicators_dataset_type', currentDatasetType);
                updateUploadButtonLabel(currentDatasetType);

                // Capturar data do arquivo enviado (lastModified) formatada em DD/MM/AAAA
                const fileDateObj = file.lastModified ? new Date(file.lastModified) : new Date();
                const formattedFileDate = `${fileDateObj.getDate().toString().padStart(2, '0')}/${(fileDateObj.getMonth() + 1).toString().padStart(2, '0')}/${fileDateObj.getFullYear()}`;

                billingMasterData = parsed;
                if (isExtrato) {
                    memoryExtratoCustom = parsed;
                    try { localStorage.setItem('empresa_extrato_last_updated', formattedFileDate); } catch(e) {}
                    try {
                        localStorage.setItem('empresa_extrato_new_era_custom', JSON.stringify(parsed));
                    } catch(e) {
                        console.warn('Extrato salvo em memória e IndexedDB (localStorage quota excedida).');
                    }
                    await idbSetDataset('empresa_extrato_new_era_custom', parsed);
                } else {
                    memoryBillingCustom = parsed;
                    try { localStorage.setItem('empresa_billing_last_updated', formattedFileDate); } catch(e) {}
                    try {
                        localStorage.setItem('empresa_billing_new_era_custom', JSON.stringify(parsed));
                    } catch(e) {
                        console.warn('Faturamento salvo em memória e IndexedDB (localStorage quota excedida).');
                    }
                    await idbSetDataset('empresa_billing_new_era_custom', parsed);
                }

                // Atualizar botões visuais
                const btnExtrato = document.getElementById('btn-dataset-extrato');
                const btnBilling = document.getElementById('btn-dataset-billing');
                if (btnExtrato && btnBilling) {
                    btnExtrato.style.background = isExtrato ? 'var(--accent-color, #3b82f6)' : 'transparent';
                    btnExtrato.style.color = isExtrato ? '#ffffff' : 'var(--text-secondary)';
                    btnBilling.style.background = !isExtrato ? 'var(--accent-color, #3b82f6)' : 'transparent';
                    btnBilling.style.color = !isExtrato ? '#ffffff' : 'var(--text-secondary)';
                }

                // Atualizar tela imediatamente no navegador local antes do envio em nuvem
                computeLatestReportDate();
                const def = getDefaultPeriod();
                const startInput = document.getElementById('filter-ind-start-date');
                const endInput = document.getElementById('filter-ind-end-date');
                if (startInput) startInput.value = def.start;
                if (endInput) endInput.value = def.end;

                populateAllIndCMS(false);
                applyIndicatorsFilter();
                if (typeof window.renderExecutiveDashboard === 'function') {
                    window.renderExecutiveDashboard();
                }

                // Sincronizar Firestore em blocos (suporta planilhas de qualquer tamanho para todos os usuários)
                let cloudSyncResult = { ok: false, reason: 'Firebase não conectado' };
                if (window.db) {
                    if (window.showNotification) {
                        window.showNotification('Planilha carregada! Sincronizando na nuvem para todos os usuários...', 'info');
                    }
                    try {
                        cloudSyncResult = await uploadDatasetToFirestoreChunked(isExtrato, parsed, formattedFileDate);
                    } catch (dbErr) {
                        console.error('Erro na sincronização em blocos no Firestore:', dbErr);
                        cloudSyncResult = { ok: false, reason: dbErr && dbErr.message ? dbErr.message : 'erro de conexão' };
                    }
                }

                if (cloudSyncResult.ok) {
                    const successMsg = isExtrato
                        ? `Sucesso! Saldo atualizado e sincronizado na nuvem (${parsed.length.toLocaleString('pt-BR')} itens em ${cloudSyncResult.totalChunks} blocos)!`
                        : `Sucesso! Faturamento atualizado e sincronizado na nuvem (${parsed.length.toLocaleString('pt-BR')} lançamentos em ${cloudSyncResult.totalChunks} blocos)!`;
                    window.showNotification(successMsg, 'success');
                } else {
                    const warnMsg = isExtrato
                        ? `Saldo carregado apenas neste navegador (${parsed.length.toLocaleString('pt-BR')} itens). Falha ao enviar para a nuvem: ${cloudSyncResult.reason}`
                        : `Faturamento carregado apenas neste navegador (${parsed.length.toLocaleString('pt-BR')} lançamentos). Falha ao enviar para a nuvem: ${cloudSyncResult.reason}`;
                    window.showNotification(warnMsg, 'error');
                }
                if (window.logUserAction) {
                    window.logUserAction(isExtrato ? `importou extrato de pedidos NEW ERA (${parsed.length} itens)` : `importou planilha de faturamento (${parsed.length} lançamentos)`);
                }

                event.target.value = '';
            } catch (err) {
                console.error('Erro ao ler planilha de faturamento:', err);
                window.showNotification('Erro ao processar planilha: ' + err.message, 'error');
                event.target.value = '';
            }
        };
        reader.readAsArrayBuffer(file);
    };

    window.exportIndicatorsSummaryToExcel = function() {
        if (!window.XLSX) {
            window.showNotification('Biblioteca Excel não disponível.', 'error');
    
        }

        try {
            const isExtrato = (currentDatasetType === 'extrato');
            const clientsMap = buildClientsMap();

            const exportRows = billingFilteredData.map(item => {
                const clientMatch = resolveClientForItem(item, clientsMap);
                const rawCnpj = item.c || (clientMatch && clientMatch['CNPJ']) || '';
            const cleanC = cleanDigits(rawCnpj);
            const cnpj = cleanC ? cleanC.padStart(14, '0') : '';
                if (isExtrato) {
                    return {
                        'Código CLIFOR': item.cli || '',
                        'CNPJ': cnpj ? formatCNPJMask(cnpj) : '',
                        'Nome Fantasia': (clientMatch && (clientMatch['FANTASIA'] || clientMatch['NOME FANTASIA'])) || item.f || '',
                        'Razão Social': (clientMatch && (clientMatch['RAZAO SOCIAL'] || clientMatch['RAZÃO SOCIAL'])) || item.z || '',
                        'Grupo Real': (clientMatch && (clientMatch['GRUPO REAL'] || clientMatch['GRUPO'])) || item.gr || '',
                        'Grupo': (clientMatch && clientMatch['GRUPO']) || item.g || '',
                        'Rede': item.r || '',
                        'Data Entrega': item.d || '',
                        'Pedido': item.nf || '',
                        'Referência Produto': item.p || '',
                        'Cor / Variante': item.cor || '',
                        'Descrição': item.desc || '',
                        'Sub-Grupo': item.sub || '',
                        'Classe Produto': item.cl || '',
                        'Valor Entregar (R$)': item.v || 0,
                        'Qtde Entregar (Peças)': item.q || 0
                    };
                }
                return {
                    'Código CLIFOR': item.cli || '',
                    'CNPJ': cnpj ? formatCNPJMask(cnpj) : '',
                    'Nome Fantasia': (clientMatch && (clientMatch['FANTASIA'] || clientMatch['NOME FANTASIA'])) || item.f || '',
                    'Razão Social': (clientMatch && (clientMatch['RAZAO SOCIAL'] || clientMatch['RAZÃO SOCIAL'])) || item.z || '',
                    'Grupo Real': (clientMatch && (clientMatch['GRUPO REAL'] || clientMatch['GRUPO'])) || item.gr || '',
                    'Grupo': (clientMatch && clientMatch['GRUPO']) || item.g || '',
                    'Rede': item.r || '',
                    'Data Emissão': item.d || '',
                    'Nota Fiscal': item.nf || '',
                    'Referência Produto': item.p || '',
                    'Cor / Variante': item.cor || '',
                    'Descrição': item.desc || '',
                    'Sub-Grupo': item.sub || '',
                    'Classe Produto': item.cl || '',
                    'Valor Total (R$)': item.v || 0,
                    'Quantidade': item.q || 0
                };
            });

            const ws = XLSX.utils.json_to_sheet(exportRows);
            const wb = XLSX.utils.book_new();
            const sheetTitle = isExtrato ? 'EXTRATO_PEDIDOS' : 'FATURAMENTO';
            XLSX.utils.book_append_sheet(wb, ws, sheetTitle);

            const now = new Date();
            const dateStr = `${now.getFullYear()}${(now.getMonth()+1).toString().padStart(2,'0')}${now.getDate().toString().padStart(2,'0')}`;
            const fileName = isExtrato ? `BOOKING_NEW_ERA_${dateStr}.xlsx` : `INDICADORES_NEW_ERA_${dateStr}.xlsx`;
            XLSX.writeFile(wb, fileName);

            window.showNotification('Relatório exportado com sucesso!', 'success');
            if (window.logUserAction) window.logUserAction(isExtrato ? 'exportou extrato de pedidos para Excel' : 'exportou relatório de indicadores para Excel');
        } catch (err) {
            console.error('Erro na exportação:', err);
            window.showNotification('Erro ao exportar relatório.', 'error');
        }
    };

    function escapeHTML(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .split('&').join('&amp;')
            .split('<').join('&lt;')
            .split('>').join('&gt;')
            .split('"').join('&quot;')
            .split("'").join('&#39;');
    }



    // ==========================================================================
    // MÓDULO COMPARATIVO: A ENTREGAR (BOOKING) X FATURAMENTO REALIZADO
    // Confrontação das Informações por CNPJ, Data de Entrega/Emissão e Mês
    // ==========================================================================

    function updateComparisonKpis(bData, eData, clientsMap) {
        let fatTotal = 0;
        let fatPieces = 0;
        let extTotal = 0;
        let extPieces = 0;
        const cnpjsFat = new Set();
        const cnpjsExt = new Set();

        bData.forEach(item => {
            fatTotal += item.v || 0;
            fatPieces += item.q || 0;
            const cMatch = resolveClientForItem(item, clientsMap);
            const rawC = item.c || (cMatch && cMatch['CNPJ']) || '';
            const cleanC = cleanDigits(rawC);
            const cnpj = cleanC ? cleanC.padStart(14, '0') : (item.cli ? `CLI_${item.cli}` : item.f);
            if (cnpj) cnpjsFat.add(cnpj);
        });

        eData.forEach(item => {
            extTotal += item.v || 0;
            extPieces += item.q || 0;
            const cMatch = resolveClientForItem(item, clientsMap);
            const rawC = item.c || (cMatch && cMatch['CNPJ']) || '';
            const cleanC = cleanDigits(rawC);
            const cnpj = cleanC ? cleanC.padStart(14, '0') : (item.cli ? `CLI_${item.cli}` : item.f);
            if (cnpj) cnpjsExt.add(cnpj);
        });

        const grandTotal = fatTotal + extTotal;
        const grandPieces = fatPieces + extPieces;
        const pctFat = grandTotal > 0 ? (fatTotal / grandTotal * 100) : 0;
        const pctExt = grandTotal > 0 ? (extTotal / grandTotal * 100) : 0;

        const isPiecesOnly = (currentKpiDisplayMode === 'pieces');
        const isBoth = (currentKpiDisplayMode === 'both');

        // KPI 1: Faturamento Realizado
        const uniqueFatNfs = new Set();
        bData.forEach(it => { if (it.nf) uniqueFatNfs.add(it.nf); });
        const uniqueExtOrders = new Set();
        eData.forEach(it => { if (it.nf) uniqueExtOrders.add(it.nf); });

        const cardTotal = document.getElementById('kpi-card-total');
        if (cardTotal) {
            cardTotal.style.display = 'block';
            cardTotal.classList.remove('highlight-blue', 'highlight-accent');
            cardTotal.classList.add('highlight-emerald');
            const titleEl = document.getElementById('kpi-total-title');
            const revEl = document.getElementById('kpi-total-revenue');
            const subEl = document.getElementById('kpi-total-sub');
            const footEl = document.getElementById('kpi-total-orders');
            if (titleEl) titleEl.textContent = isPiecesOnly ? 'Faturamento Realizado (Peças)' : 'Faturamento Realizado';
            if (revEl) revEl.textContent = isPiecesOnly ? `${numberFormatter.format(fatPieces)} pçs` : formatBRL(fatTotal);
            if (subEl) {
                if (isBoth) {
                    subEl.style.display = 'inline-flex';
                    subEl.innerHTML = `<i class='bx bx-package'></i> ${numberFormatter.format(fatPieces)} pçs`;
                } else {
                    subEl.style.display = 'none';
                }
            }
            if (footEl) footEl.textContent = `${numberFormatter.format(uniqueFatNfs.size || bData.length)} notas faturadas no período`;
        }

        // KPI 2: A Entregar (Carteira)
        const cardPieces = document.getElementById('kpi-card-pieces');
        if (cardPieces) {
            cardPieces.style.display = 'block';
            cardPieces.classList.remove('highlight-emerald', 'highlight-accent');
            cardPieces.classList.add('highlight-blue');
            const titleEl = document.getElementById('kpi-pieces-title');
            const valEl = document.getElementById('kpi-total-pieces-val');
            const subEl = document.getElementById('kpi-pieces-sub');
            const footEl = document.getElementById('kpi-pieces-footer');
            if (titleEl) titleEl.textContent = isPiecesOnly ? 'A Entregar (Peças)' : 'A Entregar (Carteira)';
            if (valEl) valEl.textContent = isPiecesOnly ? `${numberFormatter.format(extPieces)} pçs` : formatBRL(extTotal);
            if (subEl) {
                if (isBoth) {
                    subEl.innerHTML = `<i class='bx bx-package'></i> ${numberFormatter.format(extPieces)} pçs`;
                    subEl.style.display = 'inline-flex';
                } else {
                    subEl.style.display = 'none';
                }
            }
            if (footEl) footEl.textContent = isBoth ? `${numberFormatter.format(extPieces)} peças programadas` : (isPiecesOnly ? 'pedidos programados em carteira' : 'valor em carteira a entregar');
        }

        // KPI: Total Planejado
        const cardOrders = document.getElementById('kpi-card-orders');
        if (cardOrders) {
            cardOrders.style.display = 'block';
            const titleEl = document.getElementById('kpi-orders-title');
            const valEl = document.getElementById('kpi-unique-orders-val');
            const subEl = document.getElementById('kpi-orders-sub');
            const footEl = document.getElementById('kpi-orders-footer');
            if (titleEl) titleEl.textContent = isPiecesOnly ? 'Total Planejado (Peças)' : 'Total Planejado';
            if (valEl) valEl.textContent = isPiecesOnly ? `${numberFormatter.format(grandPieces)} pçs` : formatBRL(grandTotal);
            if (subEl) {
                if (isBoth) {
                    subEl.innerHTML = `<i class='bx bx-package'></i> ${numberFormatter.format(grandPieces)} pçs`;
                    subEl.style.display = 'inline-flex';
                } else {
                    subEl.style.display = 'none';
                }
            }
            if (footEl) footEl.textContent = isBoth ? `${numberFormatter.format(grandPieces)} peças consolidadas` : (isPiecesOnly ? 'volume consolidado faturado + carteira' : 'projeção consolidada de vendas');
        }

        // KPI 4: % Realizado vs Carteira
        const cardTicket = document.getElementById('kpi-card-ticket');
        if (cardTicket) {
            cardTicket.style.display = 'block';
            const titleEl = document.getElementById('kpi-ticket-title');
            const valEl = document.getElementById('kpi-avg-ticket');
            const subEl = document.getElementById('kpi-ticket-sub');
            const footEl = document.getElementById('kpi-ticket-footer');
            if (titleEl) titleEl.textContent = '% Realizado vs Carteira';
            if (valEl) valEl.textContent = `${pctFat.toFixed(1)}% faturado`;
            if (subEl) {
                subEl.style.display = 'inline-block';
                subEl.textContent = `${pctExt.toFixed(1)}% em carteira`;
            }
            if (footEl) footEl.textContent = 'conversão geral de vendas';
        }

        // KPI 5 & 6: Lojas Faturadas / Lojas em Carteira (ou Pedidos & Notas / Mix de SKUs quando houver 1 único CNPJ)
        const allCompClientsSet = new Set([...cnpjsFat, ...cnpjsExt]);
        const cardClients = document.getElementById('kpi-card-clients');
        const cardGroups = document.getElementById('kpi-card-groups');

        if (allCompClientsSet.size === 1) {
            const uniqueCompSkus = new Set();
            const uniqueCompCats = new Set();
            [...bData, ...eData].forEach(it => {
                const sku = (it.p || it.c_prod || it.d_prod || '').toString().trim();
                if (sku) uniqueCompSkus.add(sku);
                const cat = (it.sg || it.cl || '').toString().trim();
                if (cat && cat !== '-') uniqueCompCats.add(cat);
            });

            if (cardClients) {
                cardClients.style.display = 'block';
                const titleEl = document.getElementById('kpi-clients-title');
                const valEl = document.getElementById('kpi-active-clients');
                const footEl = document.getElementById('kpi-clients-coverage');
                if (titleEl) titleEl.textContent = 'Pedidos & Notas (Loja)';
                if (valEl) valEl.textContent = `${uniqueExtOrders.size} Ped. / ${uniqueFatNfs.size} NFs`;
                if (footEl) footEl.textContent = `${eData.length} itens carteira • ${bData.length} itens fat.`;
            }

            if (cardGroups) {
                cardGroups.style.display = 'block';
                const titleEl = document.getElementById('kpi-groups-title');
                const valEl = document.getElementById('kpi-active-groups');
                const footEl = document.getElementById('kpi-groups-coverage');
                const catsCount = Math.max(uniqueCompCats.size, 1);
                if (titleEl) titleEl.textContent = 'Mix de Produtos (SKUs)';
                if (valEl) valEl.textContent = `${numberFormatter.format(uniqueCompSkus.size)} SKUs`;
                if (footEl) footEl.textContent = `em ${catsCount} ${catsCount === 1 ? 'categoria trabalhada' : 'categorias trabalhadas'}`;
            }
        } else {
            if (cardClients) {
                cardClients.style.display = 'block';
                const titleEl = document.getElementById('kpi-clients-title');
                const valEl = document.getElementById('kpi-active-clients');
                const footEl = document.getElementById('kpi-clients-coverage');
                if (titleEl) titleEl.textContent = 'Lojas Faturadas';
                if (valEl) valEl.textContent = cnpjsFat.size.toString();
                if (footEl) footEl.textContent = 'clientes com faturamento emitido';
            }

            if (cardGroups) {
                cardGroups.style.display = 'block';
                const titleEl = document.getElementById('kpi-groups-title');
                const valEl = document.getElementById('kpi-active-groups');
                const footEl = document.getElementById('kpi-groups-coverage');
                if (titleEl) titleEl.textContent = 'Lojas em Carteira';
                if (valEl) valEl.textContent = cnpjsExt.size.toString();
                if (footEl) footEl.textContent = 'clientes com pedidos a entregar';
            }
        }

        const cardMonth = document.getElementById('kpi-card-month');
        if (cardMonth) cardMonth.style.display = 'none';
        const cardDay = document.getElementById('kpi-card-day');
        if (cardDay) cardDay.style.display = 'none';

        // KPI 7: Dias sem Faturamento (Confronto)
        const cardDays = document.getElementById('kpi-card-days-no-billing');
        if (cardDays) {
            cardDays.style.display = 'block';
            cardDays.classList.remove('highlight-emerald', 'highlight-amber', 'highlight-red', 'highlight-blue');
            const titleEl = document.getElementById('kpi-days-no-billing-title');
            const valEl = document.getElementById('kpi-days-no-billing-val');
            const subEl = document.getElementById('kpi-days-no-billing-sub');
            const footEl = document.getElementById('kpi-days-no-billing-footer');
            const iconBadge = document.getElementById('kpi-days-no-billing-icon');

            if (titleEl) titleEl.textContent = 'Dias sem Faturamento';
            if (iconBadge) iconBadge.innerHTML = "<i class='bx bx-time-five'></i>";

            let latestFatDate = null;
            bData.forEach(item => {
                if (!item.d) return;
                const d = parseDateBR(item.d);
                if (d && (!latestFatDate || d > latestFatDate)) {
                    latestFatDate = d;
                }
            });

            if (latestFatDate) {
                const now = new Date();
                const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                const t1 = new Date(latestFatDate.getFullYear(), latestFatDate.getMonth(), latestFatDate.getDate());
                const diffDays = Math.max(0, Math.floor((t0.getTime() - t1.getTime()) / (1000 * 60 * 60 * 24)));
                const dateFormatted = `${String(latestFatDate.getDate()).padStart(2, '0')}/${String(latestFatDate.getMonth() + 1).padStart(2, '0')}/${latestFatDate.getFullYear()}`;

                if (diffDays === 0) {
                    if (valEl) valEl.textContent = '0 dias';
                    if (subEl) { subEl.textContent = 'Hoje'; subEl.style.display = 'inline-flex'; }
                    cardDays.classList.add('highlight-emerald');
                } else if (diffDays === 1) {
                    if (valEl) valEl.textContent = '1 dia';
                    if (subEl) { subEl.textContent = 'Recente'; subEl.style.display = 'inline-flex'; }
                    cardDays.classList.add('highlight-emerald');
                } else if (diffDays === 2) {
                    if (valEl) valEl.textContent = '2 dias';
                    if (subEl) { subEl.textContent = 'Recente'; subEl.style.display = 'inline-flex'; }
                    cardDays.classList.add('highlight-emerald');
                } else if (diffDays <= 5) {
                    if (valEl) valEl.textContent = `${diffDays} dias`;
                    if (subEl) { subEl.textContent = 'Atenção'; subEl.style.display = 'inline-flex'; }
                    cardDays.classList.add('highlight-amber');
                } else {
                    if (valEl) valEl.textContent = `${diffDays} dias`;
                    if (subEl) { subEl.textContent = 'Sem emissão'; subEl.style.display = 'inline-flex'; }
                    cardDays.classList.add('highlight-red');
                }
                if (footEl) footEl.textContent = `última NF emitida em ${dateFormatted}`;
            } else {
                if (valEl) valEl.textContent = '-';
                if (subEl) { subEl.textContent = 'Sem dados'; subEl.style.display = 'inline-flex'; }
                if (footEl) footEl.textContent = 'nenhuma NF encontrada';
            }
        }

        // KPI 8: Cobertura de Carteira (Confronto)
        const cardCoverage = document.getElementById('kpi-card-coverage');
        if (cardCoverage) {
            cardCoverage.style.display = 'block';
            cardCoverage.classList.remove('highlight-emerald', 'highlight-amber', 'highlight-blue');
            const titleEl = document.getElementById('kpi-coverage-title');
            const valEl = document.getElementById('kpi-coverage-val');
            const subEl = document.getElementById('kpi-coverage-sub');
            const footEl = document.getElementById('kpi-coverage-footer');
            const iconBadge = document.getElementById('kpi-coverage-icon');

            if (titleEl) titleEl.textContent = 'Cobertura de Carteira';
            if (iconBadge) iconBadge.innerHTML = "<i class='bx bx-pie-chart-alt-2'></i>";

            // Total de clientes ativos no confronto (união dos clientes faturados + carteira)
            const allCompClients = new Set([...cnpjsFat, ...cnpjsExt]);
            const totalBase = Math.max(allCompClients.size || 0, 63);
            const billedClients = cnpjsFat.size;
            const pctCoverage = totalBase > 0 ? (billedClients / totalBase * 100) : 0;

            if (valEl) valEl.textContent = `${pctCoverage.toFixed(1).replace('.', ',')}%`;

            if (subEl) {
                subEl.style.display = 'inline-flex';
                if (pctCoverage >= 75) {
                    subEl.textContent = 'Alta positivação';
                    cardCoverage.classList.add('highlight-emerald');
                } else if (pctCoverage >= 50) {
                    subEl.textContent = 'Média';
                    cardCoverage.classList.add('highlight-amber');
                } else {
                    subEl.textContent = 'Oportunidade';
                    cardCoverage.classList.add('highlight-blue');
                }
            }

            if (footEl) {
                footEl.textContent = `${billedClients} de ${totalBase} lojas positivadas`;
            }
        }

        // KPI 9: Embalado (Confronto)
        const cardPackaged = document.getElementById('kpi-card-packaged');
        if (cardPackaged) {
            let totalEmbaladoVal = 0;
            let totalEmbaladoPcs = 0;
            eData.forEach(item => {
                totalEmbaladoVal += item.ve || 0;
                totalEmbaladoPcs += item.qe || 0;
            });

            cardPackaged.style.display = 'block';
            const elPackVal = document.getElementById('kpi-packaged-val');
            const elPackSub = document.getElementById('kpi-packaged-sub');
            const elPackFoot = document.getElementById('kpi-packaged-footer');
            if (elPackVal) {
                elPackVal.textContent = isPiecesOnly 
                    ? (numberFormatter.format(totalEmbaladoPcs) + ' pçs')
                    : formatBRL(totalEmbaladoVal);
            }
            if (elPackSub) {
                if (isBoth) {
                    elPackSub.innerHTML = "<i class='bx bx-package'></i> " + numberFormatter.format(totalEmbaladoPcs) + " pçs";
                    elPackSub.style.display = 'inline-flex';
                } else {
                    elPackSub.style.display = 'none';
                }
            }
            if (elPackFoot) {
                elPackFoot.textContent = numberFormatter.format(totalEmbaladoPcs) + ' pçs prontas para expedição';
            }
        }

        // KPI 10: Cancelado (Confronto)
        const cardCanceled = document.getElementById('kpi-card-canceled');
        if (cardCanceled) {
            let totalCanceladoVal = 0;
            let totalCanceladoPcs = 0;
            eData.forEach(item => {
                totalCanceladoVal += item.vc || 0;
                totalCanceladoPcs += item.qc || 0;
            });

            cardCanceled.style.display = 'block';
            const elCancVal = document.getElementById('kpi-canceled-val');
            const elCancSub = document.getElementById('kpi-canceled-sub');
            const elCancFoot = document.getElementById('kpi-canceled-footer');
            const baseTotal = grandTotal + totalCanceladoVal;
            const pctCanc = baseTotal > 0 ? (totalCanceladoVal / baseTotal * 100) : 0;

            if (elCancVal) {
                elCancVal.textContent = isPiecesOnly 
                    ? (numberFormatter.format(totalCanceladoPcs) + ' pçs')
                    : formatBRL(totalCanceladoVal);
            }
            if (elCancSub) {
                if (isBoth) {
                    elCancSub.innerHTML = "<i class='bx bx-x-circle'></i> " + numberFormatter.format(totalCanceladoPcs) + " pçs";
                    elCancSub.style.display = 'inline-flex';
                } else {
                    elCancSub.style.display = 'none';
                }
            }
            if (elCancFoot) {
                elCancFoot.textContent = pctCanc.toFixed(1).replace('.', ',') + '% de cancelamento no período';
            }
        }

        // KPI 11: Prazo & Desconto (Condição Comercial da Carteira no Confronto)
        let commSourceItems = eData;
        if ((!commSourceItems || commSourceItems.length === 0) && hasActiveClientSelection()) {
            const rawExt = getExtratoData();
            commSourceItems = rawExt.filter(it => {
                const cMatch = resolveClientForItem(it, clientsMap);
                const rawC = it.c || (cMatch && cMatch['CNPJ']) || '';
                const cleanC = cleanDigits(rawC);
                const cKey = cleanC ? cleanC.padStart(14, '0') : (it.cli ? `CLI_${it.cli}` : it.f);
                return cKey && allCompClientsSet.has(cKey);
            });
        }
        renderCommercialKpiCard(commSourceItems, clientsMap);

        adjustKpiTextFit();
        ensureKpiEyeButtons();
    }

    window.setComparisonChartDisplayMode = function(mode) {
        compChartDisplayMode = mode;
        const btnVal = document.getElementById('btn-comp-chart-mode-val');
        const btnQty = document.getElementById('btn-comp-chart-mode-qty');
        if (btnVal) btnVal.classList.toggle('active', mode === 'values');
        if (btnQty) btnQty.classList.toggle('active', mode === 'pieces');

        const clientsMap = buildClientsMap();
        renderComparisonCharts(lastCompFilteredBilling, lastCompFilteredExtrato, clientsMap);
    };

    const comparisonDataLabelsPlugin = {
        id: 'compDataLabels',
        afterDatasetsDraw(chart) {
            if (!showCompMonthlyValues) return;
            const ctx = chart.ctx;
            ctx.save();
            ctx.font = '600 10px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            const isPieces = (compChartDisplayMode === 'pieces');

            chart.data.datasets.forEach((ds, dsIdx) => {
                const meta = chart.getDatasetMeta(dsIdx);
                if (!meta || meta.hidden) return;
                const isLine = ds.type === 'line' || meta.type === 'line';

                meta.data.forEach((element, idx) => {
                    const val = ds.data[idx];
                    if (!val || val <= 0) return;
                    const text = formatCompactChartValue(val, isPieces);
                    if (!text) return;

                    const x = element.x;
                    const y = isLine ? element.y - 7 : element.y - 4;
                    const padX = 3;
                    const padY = 2;
                    const textWidth = ctx.measureText(text).width;
                    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
                    ctx.beginPath();
                    if (typeof ctx.roundRect === 'function') {
                        ctx.roundRect(x - (textWidth / 2) - padX, y - 10 - padY, textWidth + (padX * 2), 12 + (padY * 2), 3);
                    } else {
                        ctx.rect(x - (textWidth / 2) - padX, y - 10 - padY, textWidth + (padX * 2), 12 + (padY * 2));
                    }
                    ctx.fill();

                    ctx.fillStyle = isLine ? '#fbbf24' : (dsIdx === 0 ? '#6ee7b7' : '#93c5fd');
                    ctx.fillText(text, x, y);
                });
            });
            ctx.restore();
        }
    };

    function renderComparisonCharts(bData, eData, clientsMap) {
        if (!window.Chart) return;

        const isPieces = (compChartDisplayMode === 'pieces');

        // Totais consolidados para exibição nas legendas dos gráficos
        const totFatV = bData.reduce((acc, it) => acc + (it.v || 0), 0);
        const totFatQ = bData.reduce((acc, it) => acc + (it.q || 0), 0);
        const totExtV = eData.reduce((acc, it) => acc + (it.v || 0), 0);
        const totExtQ = eData.reduce((acc, it) => acc + (it.q || 0), 0);
        const totGrandV = totFatV + totExtV;
        const totGrandQ = totFatQ + totExtQ;

        const fatLegendLabel = isPieces ? `${totFatQ.toLocaleString('pt-BR')} p\u00E7s` : formatBRLNoCents(totFatV);
        const extLegendLabel = isPieces ? `${totExtQ.toLocaleString('pt-BR')} p\u00E7s` : formatBRLNoCents(totExtV);
        const grandLegendLabel = isPieces ? `${totGrandQ.toLocaleString('pt-BR')} p\u00E7s` : formatBRLNoCents(totGrandV);

        // 1. Confronto Mensal (Faturamento vs A Entregar)
        const ctxMonthly = document.getElementById('chart-comp-monthly')?.getContext('2d');
        if (ctxMonthly) {
            if (chartCompMonthlyInstance) chartCompMonthlyInstance.destroy();

            const monthMap = {};
            const parseMonthKey = (item) => {
                const dObj = parseDateBR(item.d);
                if (dObj) {
                    const y = dObj.getFullYear();
                    const m = (dObj.getMonth() + 1).toString().padStart(2, '0');
                    return `${y}-${m}`;
                }
                return null;
            };

            bData.forEach(item => {
                const k = parseMonthKey(item);
                if (!k) return;
                if (!monthMap[k]) monthMap[k] = { fatV: 0, fatQ: 0, extV: 0, extQ: 0 };
                monthMap[k].fatV += item.v || 0;
                monthMap[k].fatQ += item.q || 0;
            });

            eData.forEach(item => {
                const k = parseMonthKey(item);
                if (!k) return;
                if (!monthMap[k]) monthMap[k] = { fatV: 0, fatQ: 0, extV: 0, extQ: 0 };
                monthMap[k].extV += item.v || 0;
                monthMap[k].extQ += item.q || 0;
            });

            const sortedKeys = Object.keys(monthMap).sort();
            const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
            const labels = sortedKeys.map(k => {
                const [y, m] = k.split('-');
                return `${monthNames[parseInt(m, 10) - 1]}/${y.substring(2)}`;
            });

            const fatData = sortedKeys.map(k => isPieces ? monthMap[k].fatQ : monthMap[k].fatV);
            const extData = sortedKeys.map(k => isPieces ? monthMap[k].extQ : monthMap[k].extV);
            const totalData = sortedKeys.map(k => (isPieces ? monthMap[k].fatQ : monthMap[k].fatV) + (isPieces ? monthMap[k].extQ : monthMap[k].extV));

            chartCompMonthlyInstance = new Chart(ctxMonthly, {
                type: 'bar',
                data: {
                    labels,
                    datasets: [
                        {
                            label: `Faturamento Realizado (${fatLegendLabel})`,
                            data: fatData,
                            backgroundColor: 'rgba(16, 185, 129, 0.85)',
                            borderColor: '#10b981',
                            borderWidth: 1,
                            borderRadius: 4,
                            order: 2
                        },
                        {
                            label: `A Entregar (Carteira) (${extLegendLabel})`,
                            data: extData,
                            backgroundColor: 'rgba(59, 130, 246, 0.85)',
                            borderColor: '#3b82f6',
                            borderWidth: 1,
                            borderRadius: 4,
                            order: 3
                        },
                        {
                            label: `Total Consolidado (${grandLegendLabel})`,
                            data: totalData,
                            type: 'line',
                            borderColor: '#f59e0b',
                            backgroundColor: 'rgba(245, 158, 11, 0.12)',
                            borderWidth: 2,
                            tension: 0.3,
                            pointRadius: 4,
                            pointBackgroundColor: '#f59e0b',
                            order: 1
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: {
                            display: true,
                            position: 'top',
                            labels: { color: '#94a3b8', font: { size: 11, family: 'Inter' } }
                        },
                        tooltip: {
                            callbacks: {
                                label: function(ctx) {
                                    const val = ctx.parsed.y || 0;
                                    const formatted = isPieces ? `${val.toLocaleString('pt-BR')} pçs` : formatBRL(val);
                                    return ` ${ctx.dataset.label}: ${formatted}`;
                                }
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { color: 'rgba(255, 255, 255, 0.05)' },
                            ticks: { color: '#94a3b8', font: { size: 11 } }
                        },
                        y: {
                            grace: '15%',
                            grid: { color: 'rgba(255, 255, 255, 0.05)' },
                            ticks: {
                                color: '#94a3b8',
                                font: { size: 10 },
                                callback: val => isPieces ? val.toLocaleString('pt-BR') : 'R$ ' + (val >= 1000 ? (val / 1000).toFixed(0) + 'k' : val)
                            }
                        }
                    }
                },
                plugins: [comparisonDataLabelsPlugin]
            });
        }

        // 2. Evolução Diária do Confronto
        const ctxDaily = document.getElementById('chart-comp-daily')?.getContext('2d');
        if (ctxDaily) {
            if (chartCompDailyInstance) chartCompDailyInstance.destroy();

            const dateMap = {};
            bData.forEach(item => {
                if (!item.d) return;
                const dObj = parseDateBR(item.d);
                if (!dObj) return;
                const iso = dObj.toISOString().split('T')[0];
                if (!dateMap[iso]) dateMap[iso] = { label: item.d.split(' ')[0], fat: 0, ext: 0 };
                dateMap[iso].fat += isPieces ? (item.q || 0) : (item.v || 0);
            });
            eData.forEach(item => {
                if (!item.d) return;
                const dObj = parseDateBR(item.d);
                if (!dObj) return;
                const iso = dObj.toISOString().split('T')[0];
                if (!dateMap[iso]) dateMap[iso] = { label: item.d.split(' ')[0], fat: 0, ext: 0 };
                dateMap[iso].ext += isPieces ? (item.q || 0) : (item.v || 0);
            });

            const sortedDates = Object.keys(dateMap).sort();
            const labels = sortedDates.map(k => dateMap[k].label);
            const fatData = sortedDates.map(k => dateMap[k].fat);
            const extData = sortedDates.map(k => dateMap[k].ext);

            chartCompDailyInstance = new Chart(ctxDaily, {
                type: 'bar',
                data: {
                    labels,
                    datasets: [
                        {
                            label: `Faturamento do Dia (${fatLegendLabel})`,
                            data: fatData,
                            backgroundColor: 'rgba(16, 185, 129, 0.75)',
                            borderColor: '#10b981',
                            borderWidth: 1,
                            borderRadius: 3
                        },
                        {
                            label: `A Entregar no Dia (${extLegendLabel})`,
                            data: extData,
                            backgroundColor: 'rgba(59, 130, 246, 0.75)',
                            borderColor: '#3b82f6',
                            borderWidth: 1,
                            borderRadius: 3
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: { display: true, position: 'top', labels: { color: '#94a3b8', font: { size: 10 } } },
                        tooltip: {
                            callbacks: {
                                label: ctx => ` ${ctx.dataset.label}: ${isPieces ? `${(ctx.parsed.y || 0).toLocaleString('pt-BR')} pçs` : formatBRL(ctx.parsed.y || 0)}`
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { display: false },
                            ticks: {
                                color: '#94a3b8',
                                font: { size: 9 },
                                maxTicksLimit: 14
                            }
                        },
                        y: {
                            grace: '15%',
                            grid: { color: 'rgba(255, 255, 255, 0.05)' },
                            ticks: {
                                color: '#94a3b8',
                                font: { size: 9 },
                                callback: val => isPieces ? val.toLocaleString('pt-BR') : 'R$ ' + (val >= 1000 ? (val / 1000).toFixed(0) + 'k' : val)
                            }
                        }
                    }
                },
                plugins: [comparisonDataLabelsPlugin]
            });
        }

        // 3. Confronto por Divisão / Classe
        const ctxClasses = document.getElementById('chart-comp-classes')?.getContext('2d');
        if (ctxClasses) {
            if (chartCompClassesInstance) chartCompClassesInstance.destroy();

            const classMap = {};
            bData.forEach(item => {
                const cl = (item.cl || 'Outros').trim().toUpperCase();
                if (!classMap[cl]) classMap[cl] = { fat: 0, ext: 0 };
                classMap[cl].fat += isPieces ? (item.q || 0) : (item.v || 0);
            });
            eData.forEach(item => {
                const cl = (item.cl || 'Outros').trim().toUpperCase();
                if (!classMap[cl]) classMap[cl] = { fat: 0, ext: 0 };
                classMap[cl].ext += isPieces ? (item.q || 0) : (item.v || 0);
            });

            const labels = Object.keys(classMap).sort();
            const fatData = labels.map(cl => classMap[cl].fat);
            const extData = labels.map(cl => classMap[cl].ext);

            chartCompClassesInstance = new Chart(ctxClasses, {
                type: 'bar',
                data: {
                    labels,
                    datasets: [
                        {
                            label: `Faturamento Realizado (${fatLegendLabel})`,
                            data: fatData,
                            backgroundColor: 'rgba(16, 185, 129, 0.8)',
                            borderColor: '#10b981',
                            borderWidth: 1,
                            borderRadius: 4
                        },
                        {
                            label: `A Entregar (Carteira) (${extLegendLabel})`,
                            data: extData,
                            backgroundColor: 'rgba(59, 130, 246, 0.8)',
                            borderColor: '#3b82f6',
                            borderWidth: 1,
                            borderRadius: 4
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: true, position: 'top', labels: { color: '#94a3b8', font: { size: 10 } } },
                        tooltip: {
                            callbacks: {
                                label: ctx => ` ${ctx.dataset.label}: ${isPieces ? `${(ctx.parsed.y || 0).toLocaleString('pt-BR')} pçs` : formatBRL(ctx.parsed.y || 0)}`
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { display: false },
                            ticks: { color: '#94a3b8', font: { size: 10 } }
                        },
                        y: {
                            grace: '15%',
                            grid: { color: 'rgba(255, 255, 255, 0.05)' },
                            ticks: {
                                color: '#94a3b8',
                                font: { size: 9 },
                                callback: val => isPieces ? val.toLocaleString('pt-BR') : 'R$ ' + (val >= 1000 ? (val / 1000).toFixed(0) + 'k' : val)
                            }
                        }
                    }
                },
                plugins: [comparisonDataLabelsPlugin]
            });
        }
        refreshOpenChartTextViews();
    }

    // --------------------------------------------------------------------------
    // CONFRONTAÇÃO ANALÍTICA (TABELAS DE CNPJ, MÊS E DATA)
    // --------------------------------------------------------------------------
    function renderComparisonConfrontation(bData, eData, clientsMap) {
        // 1. Agrupar por CNPJ
        const cnpjGroupMap = new Map();

        const processItemCnpj = (item, isBilling) => {
            const clientMatch = resolveClientForItem(item, clientsMap);
            const rawCnpj = item.c || (clientMatch && clientMatch['CNPJ']) || '';
            const cleanC = cleanDigits(rawCnpj);
            const key = cleanC || (item.cli ? `CLI_${item.cli}` : (item.f || 'DESCONHECIDO'));

            if (!cnpjGroupMap.has(key)) {
                const fant = (clientMatch && (clientMatch['FANTASIA'] || clientMatch['NOME FANTASIA'])) || item.f || '';
                const raz = (clientMatch && (clientMatch['RAZAO SOCIAL'] || clientMatch['RAZÃO SOCIAL'])) || item.z || '';
                const cid = (clientMatch && (clientMatch['CIDADE'] || clientMatch['MUNICÍPIO'])) || item.cid || '';
                const rede = (clientMatch && clientMatch['GRUPO']) || item.r || item.g || '';

                cnpjGroupMap.set(key, {
                    key,
                    cnpjClean: cleanC,
                    cnpjFormatted: cleanC ? formatCNPJMask(cleanC.padStart(14, '0')) : (item.cli ? `Cód ${item.cli}` : '-'),
                    fantasia: fant,
                    razao: raz,
                    cidade: cid,
                    rede: rede,
                    fatV: 0,
                    fatQ: 0,
                    extV: 0,
                    extQ: 0,
                    cancV: 0,
                    cancQ: 0,
                    embV: 0,
                    embQ: 0,
                    fatOrders: new Set(),
                    extOrders: new Set(),
                    fatItemsList: [],
                    extItemsList: []
                });
            }

            const rec = cnpjGroupMap.get(key);
            const v = item.v || 0;
            const q = item.q || 0;

            if (isBilling) {
                rec.fatV += v;
                rec.fatQ += q;
                if (item.nf) rec.fatOrders.add(item.nf);
                if (rec.fatItemsList.length < 50) rec.fatItemsList.push(item);
            } else {
                rec.extV += v;
                rec.extQ += q;
                rec.cancV = (rec.cancV || 0) + (item.vc || 0);
                rec.cancQ = (rec.cancQ || 0) + (item.qc || 0);
                rec.embV = (rec.embV || 0) + (item.ve || 0);
                rec.embQ = (rec.embQ || 0) + (item.qe || 0);
                if (item.nf) rec.extOrders.add(item.nf);
                if (rec.extItemsList.length < 50) rec.extItemsList.push(item);
            }
        };

        bData.forEach(it => processItemCnpj(it, true));
        eData.forEach(it => processItemCnpj(it, false));

        currentCompCnpjList = Array.from(cnpjGroupMap.values()).map(rec => {
            const totalV = rec.fatV + rec.extV;
            const totalQ = rec.fatQ + rec.extQ;
            const pctFat = totalV > 0 ? (rec.fatV / totalV * 100) : 0;
            const pctExt = totalV > 0 ? (rec.extV / totalV * 100) : 0;
            return {
                ...rec,
                totalV,
                totalQ,
                pctFat,
                pctExt
            };
        });

        // 2. Agrupar por Mês / Ano
        const monthGroupMap = new Map();
        const monthNamesFull = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

        const processMonthItem = (item, isBilling) => {
            const dObj = parseDateBR(item.d);
            if (!dObj) return;
            const y = dObj.getFullYear();
            const m = dObj.getMonth() + 1;
            const k = `${y}-${m.toString().padStart(2, '0')}`;

            if (!monthGroupMap.has(k)) {
                monthGroupMap.set(k, {
                    key: k,
                    year: y,
                    monthNum: m,
                    label: `${monthNamesFull[m - 1]} / ${y}`,
                    fatV: 0,
                    fatQ: 0,
                    extV: 0,
                    extQ: 0,
                    fatClients: new Set(),
                    extClients: new Set()
                });
            }

            const rec = monthGroupMap.get(k);
            const v = item.v || 0;
            const q = item.q || 0;
            const clientMatch = resolveClientForItem(item, clientsMap);
            const rawClientCnpj = item.c || (clientMatch && clientMatch['CNPJ']) || '';
            const cleanClientC = cleanDigits(rawClientCnpj);
            const clientKey = cleanClientC ? cleanClientC.padStart(14, '0') : (item.cli ? `CLI_${item.cli}` : item.f);

            if (isBilling) {
                rec.fatV += v;
                rec.fatQ += q;
                if (clientKey) rec.fatClients.add(clientKey);
            } else {
                rec.extV += v;
                rec.extQ += q;
                if (clientKey) rec.extClients.add(clientKey);
            }
        };

        bData.forEach(it => processMonthItem(it, true));
        eData.forEach(it => processMonthItem(it, false));

        currentCompMonthList = Array.from(monthGroupMap.values()).map(rec => {
            const totalV = rec.fatV + rec.extV;
            const totalQ = rec.fatQ + rec.extQ;
            const pctFat = totalV > 0 ? (rec.fatV / totalV * 100) : 0;
            const pctExt = totalV > 0 ? (rec.extV / totalV * 100) : 0;
            return {
                ...rec,
                totalV,
                totalQ,
                pctFat,
                pctExt,
                fatStoresCount: rec.fatClients.size,
                extStoresCount: rec.extClients.size
            };
        }).sort((a, b) => a.key.localeCompare(b.key));

        // 3. Agrupar por Data
        const dateGroupMap = new Map();
        const weekDays = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

        const processDateItem = (item, isBilling) => {
            if (!item.d) return;
            const dObj = parseDateBR(item.d);
            if (!dObj) return;
            const iso = dObj.toISOString().split('T')[0];

            if (!dateGroupMap.has(iso)) {
                const y = dObj.getFullYear();
                const m = dObj.getMonth() + 1;
                const mKey = `${y}-${m.toString().padStart(2, '0')}`;
                const mLabel = `${monthNamesFull[m - 1]} / ${y}`;

                dateGroupMap.set(iso, {
                    iso,
                    dateStr: item.d.split(' ')[0],
                    weekDay: weekDays[dObj.getDay()],
                    timestamp: dObj.getTime(),
                    monthKey: mKey,
                    monthLabel: mLabel,
                    monthNum: m,
                    year: y,
                    fatV: 0,
                    fatQ: 0,
                    extV: 0,
                    extQ: 0
                });
            }

            const rec = dateGroupMap.get(iso);
            if (isBilling) {
                rec.fatV += item.v || 0;
                rec.fatQ += item.q || 0;
            } else {
                rec.extV += item.v || 0;
                rec.extQ += item.q || 0;
            }
        };

        bData.forEach(it => processDateItem(it, true));
        eData.forEach(it => processDateItem(it, false));

        currentCompDateList = Array.from(dateGroupMap.values()).map(rec => {
            const totalV = rec.fatV + rec.extV;
            const totalQ = rec.fatQ + rec.extQ;
            let status = 'Faturado e Programado';
            if (rec.fatV > 0 && rec.extV === 0) status = 'Somente Faturado';
            else if (rec.extV > 0 && rec.fatV === 0) status = 'Somente Programado';
            return {
                ...rec,
                totalV,
                totalQ,
                status
            };
        }).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

        // Deixar agrupado por mês e recolhido por padrão conforme solicitado
        compDateCollapsedMonths.clear();
        currentCompDateList.forEach(d => {
            if (d.monthKey) compDateCollapsedMonths.add(d.monthKey);
        });
        const lblExpand = document.getElementById('label-comp-date-expand-all');
        const iconExpand = document.getElementById('icon-comp-date-expand-all');
        if (lblExpand) lblExpand.textContent = 'Expandir Todos';
        if (iconExpand) iconExpand.className = 'bx bx-expand-vertical';

        // Atualizar badge de contagem
        const totalBadge = document.getElementById('comp-table-total-badge');
        if (totalBadge) {
            totalBadge.textContent = `${currentCompCnpjList.length} Lojas / CNPJs`;
        }

        renderCompCnpjTable();
        renderCompMonthTable();
        renderCompDateTable();
        buildCompProductList(bData, eData, clientsMap);
    }

    function buildCompProductList(bData, eData, clientsMap) {
        if (!bData) bData = lastCompFilteredBilling || [];
        if (!eData) eData = lastCompFilteredExtrato || [];
        if (!clientsMap) clientsMap = buildClientsMap();

        // Atualizar estado visual dos botoes de alternancia
        document.querySelectorAll('.btn-product-mode-pill').forEach(btn => {
            const isTarget = (btn.getAttribute('onclick') && btn.getAttribute('onclick').indexOf("'" + compProductGroupMode + "'") !== -1) || btn.id.indexOf(compProductGroupMode) !== -1;
            btn.classList.toggle('active', isTarget);
        });

        const productGroupMap = new Map();

        const processProductItem = (item, isBilling) => {
            const pCode = (item.p || '').trim();
            const pDesc = (item.desc || '').trim();
            const pCor = (item.cor || '').toString().trim().toUpperCase();
            const pCorNome = (item.corNome || '').toString().trim().toUpperCase();
            const pSub = (item.sub || 'Nao Definido').trim();
            const pClass = (item.cl || 'Nao Definido').trim();

            let key;
            if (compProductGroupMode === 'sku') {
                key = pCor ? `${pCode.toUpperCase()}__${pCor}` : (pCode.toUpperCase() || pDesc.toUpperCase() || 'SEM_REF');
            } else {
                key = pCode.toUpperCase() || pDesc.toUpperCase() || 'SEM_REF';
            }

            if (!productGroupMap.has(key)) {
                productGroupMap.set(key, {
                    key: key,
                    code: pCode,
                    cor: pCor,
                    corNome: pCorNome,
                    desc: pDesc || pCode || 'Produto sem descricao',
                    sub: pSub,
                    cl: pClass,
                    colors: {},
                    fatV: 0,
                    fatQ: 0,
                    extV: 0,
                    extQ: 0,
                    cancV: 0,
                    cancQ: 0,
                    embV: 0,
                    embQ: 0
                });
            }

            const rec = productGroupMap.get(key);
            const v = item.v || 0;
            const q = item.q || 0;

            if (pCor) {
                rec.colors[pCor] = (rec.colors[pCor] || 0) + (q || 1);
                if (!rec.cor) rec.cor = pCor;
            }
            if (pCorNome && !rec.corNome) rec.corNome = pCorNome;
            if ((!rec.sub || rec.sub === 'Nao Definido') && pSub && pSub !== 'Nao Definido') rec.sub = pSub;
            if ((!rec.cl || rec.cl === 'Nao Definido') && pClass && pClass !== 'Nao Definido') rec.cl = pClass;
            if ((!rec.desc || rec.desc === pCode) && pDesc) rec.desc = pDesc;

            if (isBilling) {
                rec.fatV += v;
                rec.fatQ += q;
            } else {
                rec.extV += v;
                rec.extQ += q;
                rec.cancV = (rec.cancV || 0) + (item.vc || 0);
                rec.cancQ = (rec.cancQ || 0) + (item.qc || 0);
                rec.embV = (rec.embV || 0) + (item.ve || 0);
                rec.embQ = (rec.embQ || 0) + (item.qe || 0);
            }
        };

        (bData || []).forEach(it => processProductItem(it, true));
        (eData || []).forEach(it => processProductItem(it, false));

        currentCompProductList = Array.from(productGroupMap.values()).map(rec => {
            const totalV = rec.fatV + rec.extV;
            const totalQ = rec.fatQ + rec.extQ;
            const pctFat = totalV > 0 ? (rec.fatV / totalV * 100) : 0;
            const pctExt = totalV > 0 ? (rec.extV / totalV * 100) : 0;

            if (compProductGroupMode === 'ref') {
                let primaryCor = '';
                const colorEntries = Object.entries(rec.colors || {});
                if (colorEntries.length > 0) {
                    colorEntries.sort((a, b) => b[1] - a[1]);
                    primaryCor = colorEntries[0][0];
                } else if (rec.code && KNOWN_PRODUCT_COLORS[rec.code.toLowerCase()]) {
                    primaryCor = KNOWN_PRODUCT_COLORS[rec.code.toLowerCase()];
                }
                rec.cor = primaryCor;
            }

            let status = 'Parcial';
            let statusClass = 'status-partial';
            if (rec.fatV > 0 && rec.extV === 0) {
                status = '100% Faturado';
                statusClass = 'status-billed';
            } else if (rec.fatV === 0 && rec.extV > 0) {
                status = '100% Carteira';
                statusClass = 'status-pending';
            }

            return {
                ...rec,
                totalV,
                totalQ,
                pctFat,
                pctExt,
                status,
                statusClass
            };
        });

        renderCompProductTable();
        updateCompProductKpis(currentCompProductList);
        renderCompProductRankings(currentCompProductList, bData, eData, clientsMap);
    }

    window.sortCompCnpjTable = function(col) {
        if (compCnpjSortCol === col) {
            compCnpjSortDir = (compCnpjSortDir === 'desc') ? 'asc' : 'desc';
        } else {
            compCnpjSortCol = col;
            compCnpjSortDir = ['cnpj', 'fantasia', 'rede'].includes(col) ? 'asc' : 'desc';
        }
        renderCompCnpjTable();
    };

    function renderCompDetailBoxHtml(row) {
        return `
            <tr class="comp-detail-row" id="comp-detail-${row.key}">
                <td colspan="12" style="padding: 0.75rem 1rem; background: rgba(15, 23, 42, 0.45);">
                    <div class="comp-detail-box">
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
                            <!-- Coluna 1: Pedidos a Entregar -->
                            <div style="background: rgba(16, 185, 129, 0.05); border: 1px solid rgba(16, 185, 129, 0.2); border-radius: 6px; padding: 0.75rem;">
                                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
                                    <span style="font-weight: 600; color: #3b82f6; font-size: 0.8rem;">
                                        <i class='bx bx-package'></i> Pedidos em Carteira (${row.extItemsList.length} itens)
                                    </span>
                                    <span style="font-size: 0.75rem; color: #60a5fa;" class="font-mono">${formatBRL(row.extV)} | ${row.extQ.toLocaleString('pt-BR')} pçs</span>
                                </div>
                                <div style="max-height: 180px; overflow-y: auto;" class="custom-scrollbar">
                                    ${renderDetailItemsTable(row.extItemsList, 'Data Entrega', 'Pedido')}
                                </div>
                            </div>

                            <!-- Coluna 2: Notas Faturadas -->
                            <div style="background: rgba(16, 185, 129, 0.05); border: 1px solid rgba(16, 185, 129, 0.2); border-radius: 6px; padding: 0.75rem;">
                                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
                                    <span style="font-weight: 600; color: #10b981; font-size: 0.8rem;">
                                        <i class='bx bx-receipt'></i> Notas Faturadas (${row.fatItemsList.length} itens)
                                    </span>
                                    <span style="font-size: 0.75rem; color: #34d399;" class="font-mono">${formatBRL(row.fatV)} | ${row.fatQ.toLocaleString('pt-BR')} pçs</span>
                                </div>
                                <div style="max-height: 180px; overflow-y: auto;" class="custom-scrollbar">
                                    ${renderDetailItemsTable(row.fatItemsList, 'Data Emissão', 'NF')}
                                </div>
                            </div>
                        </div>
                    </div>
                </td>
            </tr>
        `;
    }

    function renderCompCnpjTable() {
        const tbody = document.getElementById('comp-tbody-cnpj');
        if (!tbody) return;

        // Sincronizar select de ordenão
        const sortSelect = document.getElementById('comp-sort-select');
        if (sortSelect) {
            if (compCnpjSortCol === 'totalV' && compCnpjSortDir === 'desc') sortSelect.value = 'total_desc';
            else if (compCnpjSortCol === 'fatV' && compCnpjSortDir === 'desc') sortSelect.value = 'fat_desc';
            else if (compCnpjSortCol === 'extV' && compCnpjSortDir === 'desc') sortSelect.value = 'ext_desc';
            else if (compCnpjSortCol === 'pctFat' && compCnpjSortDir === 'desc') sortSelect.value = 'pct_fat_desc';
            else if (compCnpjSortCol === 'pctExt' && compCnpjSortDir === 'desc') sortSelect.value = 'pct_ext_desc';
        }

        // Atualizar classes e ícones dos cabeçalhos
        const cnpjCols = ['cnpj', 'fantasia', 'rede', 'fatV', 'fatQ', 'extV', 'extQ', 'cancV', 'cancQ', 'totalV', 'pctFat'];
        cnpjCols.forEach(c => {
            const th = document.getElementById(`th-cnpj-${c}`);
            if (th) {
                const icon = th.querySelector('.th-sort-icon i');
                if (c === compCnpjSortCol) {
                    th.classList.add('active-sort');
                    if (icon) icon.className = (compCnpjSortDir === 'desc') ? 'bx bx-sort-down' : 'bx bx-sort-up';
                } else {
                    th.classList.remove('active-sort');
                    if (icon) icon.className = 'bx bx-sort';
                }
            }
        });

        let filtered = [...currentCompCnpjList];

        // Comparador de ordenão dinâmico
        const compareItems = (a, b) => {
            let res = 0;
            if (['cnpj', 'fantasia', 'rede'].includes(compCnpjSortCol)) {
                let valA = (compCnpjSortCol === 'cnpj') ? (a.cnpjClean || '') : (compCnpjSortCol === 'fantasia' ? (a.fantasia || a.razao || '') : (a.rede || a.cidade || ''));
                let valB = (compCnpjSortCol === 'cnpj') ? (b.cnpjClean || '') : (compCnpjSortCol === 'fantasia' ? (b.fantasia || b.razao || '') : (b.rede || b.cidade || ''));
                res = valA.localeCompare(valB, 'pt-BR', { sensitivity: 'base' });
                return (compCnpjSortDir === 'desc') ? -res : res;
            } else {
                let numA = a[compCnpjSortCol] !== undefined ? (a[compCnpjSortCol] || 0) : (a.totalV || 0);
                let numB = b[compCnpjSortCol] !== undefined ? (b[compCnpjSortCol] || 0) : (b.totalV || 0);
                res = numB - numA; // desc padrão
                return (compCnpjSortDir === 'asc') ? -res : res;
            }
        };

        filtered.sort(compareItems);

        // Se houver apenas 1 loja filtrada, expande automaticamente o resumo e a loja
        if (filtered.length === 1) {
            compMasterSummaryExpanded = true;
            const singleStore = filtered[0];
            const gName = (singleStore.rede || singleStore.grupo || singleStore.fantasia || 'Sem Grupo').trim() || 'Sem Grupo';
            compExpandedGroups.add(gName);
            compExpandedCnpjs.add(singleStore.key);
        }

        if (filtered.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="12" style="text-align: center; padding: 2rem; color: var(--text-secondary);">
                        <i class='bx bx-search-alt' style="font-size: 2rem; display: block; margin-bottom: 0.5rem; opacity: 0.5;"></i>
                        Nenhum CNPJ ou loja encontrado com os critérios selecionados.
                    </td>
                </tr>
            `;
            const tfoot = document.getElementById('comp-tfoot-cnpj');
            if (tfoot) tfoot.innerHTML = '';
            return;
        }

        // Linha de Total Consolidado das lojas filtradas
        let sumFatV = 0, sumFatQ = 0, sumExtV = 0, sumExtQ = 0, sumTotalV = 0;
        let sumCancV = 0, sumCancQ = 0, sumEmbV = 0, sumEmbQ = 0;
        filtered.forEach(row => {
            sumFatV += row.fatV || 0;
            sumFatQ += row.fatQ || 0;
            sumExtV += row.extV || 0;
            sumExtQ += row.extQ || 0;
            sumTotalV += row.totalV || 0;
            sumCancV += row.cancV || 0;
            sumCancQ += row.cancQ || 0;
            sumEmbV += row.embV || 0;
            sumEmbQ += row.embQ || 0;
        });
        const sumGrossTotal = sumTotalV + sumCancV;
        const sumPctFat = sumGrossTotal > 0 ? (sumFatV / sumGrossTotal * 100) : 0;
        const sumPctExt = sumGrossTotal > 0 ? (sumExtV / sumGrossTotal * 100) : 0;
        const sumPctCanc = sumGrossTotal > 0 ? (sumCancV / sumGrossTotal * 100) : 0;

        // Sincronizar o botao do cabecalho do card (Recolher / Expandir)
        const cardToggleIcon = document.getElementById('icon-toggle-comp-card');
        const cardToggleLabel = document.getElementById('label-toggle-comp-card');
        if (cardToggleIcon) cardToggleIcon.className = compMasterSummaryExpanded ? 'bx bx-chevron-up' : 'bx bx-chevron-down';
        if (cardToggleLabel) cardToggleLabel.textContent = compMasterSummaryExpanded ? 'Recolher' : 'Expandir';

        // Ocultar barra de controles e cabecalho da tabela quando recolhido
        const controlsBar = document.getElementById('comp-controls-bar');
        if (controlsBar) controlsBar.style.display = compMasterSummaryExpanded ? 'flex' : 'none';

        const tableThead = document.querySelector('#comp-table-cnpj thead');
        if (tableThead) tableThead.style.display = ''; // Cabecalho thead sempre visivel

        const masterSummaryRowHtml = `
            <tr class="comp-row comp-master-summary-row" onclick="toggleCompMasterSummary()" style="cursor: pointer; background: rgba(59, 130, 246, 0.14); border-top: 2px solid rgba(59, 130, 246, 0.35);">
                <td class="font-mono" style="font-weight: 800; font-size: 0.80rem; white-space: nowrap; color: #fbbf24;">
                    <i class='bx bx-calculator' style="color: #fbbf24; margin-right: 4px;"></i> TOTAL
                </td>
                <td>
                    <div style="font-weight: 700; color: #fbbf24; font-size: 0.78rem;">${filtered.length} ${filtered.length === 1 ? 'Loja Consolidada' : 'Lojas Consolidadas'}</div>
                    <div style="font-size: 0.70rem; color: var(--text-secondary);">Soma geral da seleção</div>
                </td>
                <td style="font-size: 0.76rem; font-weight: 600;">
                    <span class="badge" style="background: rgba(251, 191, 36, 0.15); color: #fbbf24; padding: 2px 7px; border-radius: 4px;">TOTAL</span>
                </td>
                <td style="text-align: right; font-weight: 700; color: #34d399; font-size: 0.78rem;" class="font-mono">${formatBRL(sumFatV)}</td>
                <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #cbd5e1;" class="font-mono">${sumFatQ.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 700; color: #60a5fa; font-size: 0.78rem;" class="font-mono">${formatBRL(sumExtV)}</td>
                <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #cbd5e1;" class="font-mono">${sumExtQ.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 700; color: #f87171; font-size: 0.78rem;" class="font-mono">${sumCancV > 0 ? formatBRL(sumCancV) : '-'}</td>
                <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #f87171;" class="font-mono">${sumCancQ > 0 ? sumCancQ.toLocaleString('pt-BR') : '-'}</td>
                <td style="text-align: right; font-weight: 700; color: #fbbf24; font-size: 0.78rem;" class="font-mono">${formatBRL(sumTotalV)}</td>
                <td>
                    <div class="comp-progress-wrap">
                        <div class="comp-progress-bar">
                            <div class="comp-bar-fat" style="width: ${sumPctFat.toFixed(1)}%; background: #10b981;" title="Faturado: ${sumPctFat.toFixed(1)}%"></div>
                            <div class="comp-bar-ext" style="width: ${sumPctExt.toFixed(1)}%; background: #3b82f6;" title="A Entregar: ${sumPctExt.toFixed(1)}%"></div>
                            <div class="comp-bar-canc" style="width: ${sumPctCanc.toFixed(1)}%; background: #ef4444;" title="Cancelado: ${sumPctCanc.toFixed(1)}%"></div>
                        </div>
                        <div class="comp-progress-labels" style="font-size: 0.72rem;">
                            <span style="color: #34d399; font-weight: 700;">${sumPctFat.toFixed(0)}%</span>
                            <span style="color: #60a5fa; font-weight: 700;">${sumPctExt.toFixed(0)}%</span>
                            ${sumCancV > 0 ? `<span style="color: #f87171; font-weight: 700;">${sumPctCanc.toFixed(0)}%</span>` : ''}
                        </div>
                    </div>
                </td>
                <td style="text-align: center;" onclick="event.stopPropagation()">
                    <button type="button" class="btn-comp-detail btn-icon-only" onclick="toggleCompMasterSummary()" title="${compMasterSummaryExpanded ? 'Recolher lista' : 'Expandir lista'}">
                        <i class='bx ${compMasterSummaryExpanded ? 'bx-chevron-up' : 'bx-chevron-down'}'></i>
                    </button>
                </td>
            </tr>
        `;
        const tfoot = document.getElementById('comp-tfoot-cnpj');
        if (tfoot) tfoot.innerHTML = masterSummaryRowHtml;
        if (!compMasterSummaryExpanded) {
            tbody.innerHTML = '';
            return;
        }

        let html = '';

        // Lista direta por CNPJ (sem agrupamento intermediário por Rede/Grupo)
        filtered.forEach(row => {
            const isExpanded = compExpandedCnpjs.has(row.key);
            const clientTitle = row.fantasia || row.razao || 'Cliente sem nome';
            const clientSub = (row.razao && row.fantasia && row.razao.toUpperCase() !== row.fantasia.toUpperCase()) ? row.razao : '';
            const storeGross = (row.totalV || 0) + (row.cancV || 0);
            const storePctFat = storeGross > 0 ? (row.fatV / storeGross * 100) : 0;
            const storePctExt = storeGross > 0 ? (row.extV / storeGross * 100) : 0;
            const storePctCanc = storeGross > 0 ? ((row.cancV || 0) / storeGross * 100) : 0;

            html += `
                <tr class="comp-row" id="comp-row-${row.key}" onclick="toggleCompDetail('${row.key}')" style="cursor: pointer;">
                    <td class="font-mono text-accent" style="font-weight: 600; font-size: 0.78rem; white-space: nowrap;">${escapeHTML(row.cnpjFormatted)}</td>
                    <td>
                        <div style="font-weight: 600; color: var(--text-primary); font-size: 0.8rem;">
                            <span>${escapeHTML(clientTitle)}</span>
                        </div>
                        ${clientSub ? `<div style="font-size: 0.72rem; color: var(--text-secondary);">${escapeHTML(clientSub)}</div>` : ''}
                    </td>
                    <td style="font-size: 0.76rem;">
                        <div style="font-weight: 500; color: #cbd5e1;">${escapeHTML(row.rede || '-')}</div>
                        ${row.cidade ? `<div style="font-size: 0.70rem; color: var(--text-secondary);">${escapeHTML(row.cidade)}</div>` : ''}
                    </td>
                    <td style="text-align: right; font-weight: 600; color: #34d399;" class="font-mono">${formatBRL(row.fatV)}</td>
                    <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">${row.fatQ.toLocaleString('pt-BR')}</td>
                    <td style="text-align: right; font-weight: 600; color: #60a5fa;" class="font-mono">${formatBRL(row.extV)}</td>
                    <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">${row.extQ.toLocaleString('pt-BR')}</td>
                    <td style="text-align: right; font-weight: 600; color: #f87171;" class="font-mono">${row.cancV > 0 ? formatBRL(row.cancV) : '-'}</td>
                    <td style="text-align: right; font-size: 0.78rem; color: #f87171;" class="font-mono">${row.cancQ > 0 ? row.cancQ.toLocaleString('pt-BR') : '-'}</td>
                    <td style="text-align: right; font-weight: 700; color: #fbbf24;" class="font-mono">${formatBRL(row.totalV)}</td>
                    <td>
                        <div class="comp-progress-wrap">
                            <div class="comp-progress-bar">
                                <div class="comp-bar-fat" style="width: ${storePctFat.toFixed(1)}%; background: #10b981;" title="Faturado: ${storePctFat.toFixed(1)}%"></div>
                                <div class="comp-bar-ext" style="width: ${storePctExt.toFixed(1)}%; background: #3b82f6;" title="A Entregar: ${storePctExt.toFixed(1)}%"></div>
                                <div class="comp-bar-canc" style="width: ${storePctCanc.toFixed(1)}%; background: #ef4444;" title="Cancelado: ${storePctCanc.toFixed(1)}%"></div>
                            </div>
                            <div class="comp-progress-labels">
                                <span style="color: #34d399;">${storePctFat.toFixed(0)}%</span>
                                <span style="color: #60a5fa;">${storePctExt.toFixed(0)}%</span>
                                ${row.cancV > 0 ? `<span style="color: #f87171;">${storePctCanc.toFixed(0)}%</span>` : ''}
                            </div>
                        </div>
                    </td>
                    <td style="text-align: center;" onclick="event.stopPropagation()">
                        <button type="button" class="btn-comp-detail btn-icon-only" onclick="toggleCompDetail('${row.key}')" title="Ver pedidos em carteira e notas fiscais">
                            <i class='bx ${isExpanded ? 'bx-chevron-up' : 'bx-chevron-down'}'></i>
                        </button>
                    </td>
                </tr>
            `;

            if (isExpanded) {
                html += renderCompDetailBoxHtml(row);
            }
        });

        tbody.innerHTML = html;
    }
    function renderDetailItemsTable(items, dateHeader, docHeader) {
        if (!items || items.length === 0) {
            return `<div style="font-size: 0.75rem; color: var(--text-secondary); text-align: center; padding: 1rem;">Nenhum registro para este cliente.</div>`;
        }
        const isExtrato = (docHeader === 'Pedido' || currentDatasetType === 'extrato');
        let out = `
            <table style="width: 100%; border-collapse: collapse; font-size: 0.72rem; text-align: left;">
                <thead>
                    <tr style="color: var(--text-secondary); border-bottom: 1px solid rgba(255,255,255,0.08);">
                        <th style="padding: 3px 6px;">${docHeader}</th>
                        <th style="padding: 3px 6px;">${dateHeader}</th>
                        <th style="padding: 3px 6px;">Produto</th>
                        ${isExtrato ? `<th style="padding: 3px 6px;">Prazo</th><th style="padding: 3px 6px;">Desc</th><th style="padding: 3px 6px;">Status</th>` : ''}
                        <th style="padding: 3px 6px; text-align: right;">Qtd</th>
                        <th style="padding: 3px 6px; text-align: right;">Valor</th>
                    </tr>
                </thead>
                <tbody>
        `;
        items.forEach(it => {
            const v = it.v || it.vg || 0;
            const q = it.q || 0;
            const docNum = (it.nf || it.ped || it.pedido || '').toString().trim();
            const dateStr = (it.d ? it.d.split(' ')[0] : '-');
            const prodCode = (it.p || it.desc || '-').toString().trim();

            let statusBadge = '';
            if (it.status === 'Cancelado' || it.qc > 0) {
                statusBadge = `<span class="badge" style="background: rgba(239,68,68,0.15); color: #f87171; padding: 1px 5px; border-radius: 3px; font-size: 0.68rem;">Cancelado</span>`;
            } else if (it.status === 'Embalado' || it.qe > 0) {
                statusBadge = `<span class="badge" style="background: rgba(56,189,248,0.15); color: #38bdf8; padding: 1px 5px; border-radius: 3px; font-size: 0.68rem;">Embalado</span>`;
            } else {
                statusBadge = `<span class="badge" style="background: rgba(59,130,246,0.15); color: #60a5fa; padding: 1px 5px; border-radius: 3px; font-size: 0.68rem;">A Entregar</span>`;
            }

            const pInfo = !isExtrato ? getPedidoInfoForNf(docNum) : null;
            const pedDisplay = isExtrato 
                ? (it.pedExt ? `<span style="font-size:0.68rem; color:#818cf8; display:block;">Ext: ${escapeHTML(it.pedExt)}</span>` : '')
                : (pInfo && pInfo.ped ? `<span style="font-size:0.68rem; color:#818cf8; display:block;" title="Pedido: ${pInfo.ped}${pInfo.pedExt ? ' | Ext: ' + pInfo.pedExt : ''}">Ped: ${pInfo.ped}${pInfo.pedExt ? ' (Ext: ' + pInfo.pedExt + ')' : ''}</span>` : '');

            const docCell = docNum ? `
                <span class="nf-cell-link" onclick="openNfItemsModal('${escapeHTML(docNum)}', '${escapeHTML(it.f || it.z || '')}', '${escapeHTML(dateStr)}')" title="Clique para abrir detalhamento da NF com fotos, referências, quantidades e valores">
                    <i class='bx bx-receipt'></i> ${escapeHTML(docNum)}
                </span>
                ${pedDisplay}
                <span style="display:none;">
                </span>
            ` : '-';

            const prodCell = (it.p) ? `
                <span style="cursor: pointer; color: #93c5fd; text-decoration: underline; text-decoration-style: dotted;" onclick="openProductImageModal('${escapeHTML(it.p)}', '${escapeHTML(it.cor || '')}', '${escapeHTML(it.desc || '')}')" title="Clique para ver a foto do produto">${escapeHTML(prodCode)}</span>
            ` : escapeHTML(prodCode);

            out += `
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.03);" class="${docNum ? 'nf-clickable' : ''}">
                    <td style="padding: 4px 6px;" class="font-mono">${docCell}</td>
                    <td style="padding: 4px 6px;" class="font-mono">${escapeHTML(dateStr)}</td>
                    <td style="padding: 4px 6px; max-width: 140px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHTML(it.desc || '')}">${prodCell}</td>
                    ${isExtrato ? `
                        <td style="padding: 4px 6px; white-space: nowrap;" title="${escapeHTML(it.prazo || '-')}">${escapeHTML(it.prazo || '-')}</td>
                        <td style="padding: 4px 6px;" class="font-mono">${it.desconto ? it.desconto + '%' : '-'}</td>
                        <td style="padding: 4px 6px;">${statusBadge}</td>
                    ` : ''}
                    <td style="padding: 4px 6px; text-align: right;" class="font-mono">${q}</td>
                    <td style="padding: 4px 6px; text-align: right; font-weight: 600;" class="font-mono">${formatBRL(v)}</td>
                </tr>
            `;
        });
        out += `</tbody></table>`;
        return out;
    }

    window.sortCompMonthTable = function(col) {
        if (compMonthSortCol === col) {
            compMonthSortDir = (compMonthSortDir === 'desc') ? 'asc' : 'desc';
        } else {
            compMonthSortCol = col;
            compMonthSortDir = (col === 'key') ? 'asc' : 'desc';
        }
        renderCompMonthTable();
    };

    function renderCompMonthTable() {
        const tbody = document.getElementById('comp-tbody-month');
        if (!tbody) return;

        // Atualizar classes e ícones dos cabeçalhos
        const monthCols = ['key', 'fatV', 'fatQ', 'extV', 'extQ', 'totalV', 'totalQ', 'fatStoresCount', 'extStoresCount'];
        monthCols.forEach(c => {
            const th = document.getElementById(`th-month-${c}`);
            if (th) {
                const icon = th.querySelector('.th-sort-icon i');
                if (c === compMonthSortCol) {
                    th.classList.add('active-sort');
                    if (icon) icon.className = (compMonthSortDir === 'desc') ? 'bx bx-sort-down' : 'bx bx-sort-up';
                } else {
                    th.classList.remove('active-sort');
                    if (icon) icon.className = 'bx bx-sort';
                }
            }
        });

        if (currentCompMonthList.length === 0) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 2rem; color: var(--text-secondary);">Nenhum dado mensal no período selecionado.</td></tr>`;
    
        }

        const sortedMonths = [...currentCompMonthList].sort((a, b) => {
            let res = 0;
            if (compMonthSortCol === 'key') {
                res = b.key.localeCompare(a.key);
            } else if (['fatV', 'fatQ', 'extV', 'extQ', 'totalV', 'totalQ', 'fatStoresCount', 'extStoresCount'].includes(compMonthSortCol)) {
                res = (b[compMonthSortCol] || 0) - (a[compMonthSortCol] || 0);
            } else {
                res = b.key.localeCompare(a.key);
            }
            return (compMonthSortDir === 'desc') ? res : -res;
        });

        let totFatV = 0, totFatQ = 0, totExtV = 0, totExtQ = 0, totGrandV = 0, totGrandQ = 0;
        let html = '';

        sortedMonths.forEach(m => {
            totFatV += m.fatV;
            totFatQ += m.fatQ;
            totExtV += m.extV;
            totExtQ += m.extQ;
            totGrandV += m.totalV;
            totGrandQ += m.totalQ;

            html += `
                <tr>
                    <td style="font-weight: 600; color: var(--text-primary);">${escapeHTML(m.label)}</td>
                    <td style="text-align: right; font-weight: 600; color: #34d399;" class="font-mono">${formatBRL(m.fatV)}</td>
                    <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">${m.fatQ.toLocaleString('pt-BR')}</td>
                    <td style="text-align: right; font-weight: 600; color: #60a5fa;" class="font-mono">${formatBRL(m.extV)}</td>
                    <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">${m.extQ.toLocaleString('pt-BR')}</td>
                    <td style="text-align: right; font-weight: 700; color: #fbbf24;" class="font-mono">${formatBRL(m.totalV)}</td>
                    <td style="text-align: right; font-size: 0.78rem; font-weight: 600; color: #f8fafc;" class="font-mono">${m.totalQ.toLocaleString('pt-BR')}</td>
                    <td>
                        <div class="comp-progress-wrap">
                            <div class="comp-progress-bar">
                                <div class="comp-bar-fat" style="width: ${m.pctFat.toFixed(1)}%;"></div>
                                <div class="comp-bar-ext" style="width: ${m.pctExt.toFixed(1)}%;"></div>
                            </div>
                            <div class="comp-progress-labels">
                                <span style="color: #34d399;">${m.pctFat.toFixed(0)}% Fat</span>
                                <span style="color: #60a5fa;">${m.pctExt.toFixed(0)}% Entr</span>
                            </div>
                        </div>
                    </td>
                    <td style="text-align: right; font-size: 0.78rem;" class="font-mono">${m.fatStoresCount} lojas</td>
                    <td style="text-align: right; font-size: 0.78rem;" class="font-mono">${m.extStoresCount} lojas</td>
                </tr>
            `;
        });

        const totalPctFat = totGrandV > 0 ? (totFatV / totGrandV * 100) : 0;
        const totalPctExt = totGrandV > 0 ? (totExtV / totGrandV * 100) : 0;

        const tableThead = document.querySelector('#comp-table-month thead');
        if (tableThead) tableThead.style.display = '';

        const monthMasterSummaryRowHtml = `
            <tr class="comp-row comp-master-summary-row" onclick="toggleCompMasterSummary()" style="cursor: pointer; background: rgba(59, 130, 246, 0.12); border-bottom: 2px solid rgba(59, 130, 246, 0.3);">
                <td class="font-mono" style="font-weight: 800; font-size: 0.80rem; white-space: nowrap; color: #fbbf24;">
                    <i class='bx ${compMasterSummaryExpanded ? 'bx-chevron-up' : 'bx-chevron-down'}' style="font-size: 1.15rem; margin-right: 4px; vertical-align: middle; color: #fbbf24;"></i>
                    <i class='bx bx-calculator' style="color: #fbbf24; margin-right: 2px;"></i> TOTAL
                </td>
                <td style="text-align: right; font-weight: 700; color: #34d399; font-size: 0.78rem;" class="font-mono">${formatBRL(totFatV)}</td>
                <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #cbd5e1;" class="font-mono">${totFatQ.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 700; color: #60a5fa; font-size: 0.78rem;" class="font-mono">${formatBRL(totExtV)}</td>
                <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #cbd5e1;" class="font-mono">${totExtQ.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 700; color: #fbbf24; font-size: 0.78rem;" class="font-mono">${formatBRL(totGrandV)}</td>
                <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #cbd5e1;" class="font-mono">${totGrandQ.toLocaleString('pt-BR')}</td>
                <td>
                    <div class="comp-progress-wrap">
                        <div class="comp-progress-bar">
                            <div class="comp-bar-fat" style="width: ${totalPctFat.toFixed(1)}%;"></div>
                            <div class="comp-bar-ext" style="width: ${totalPctExt.toFixed(1)}%;"></div>
                        </div>
                        <div class="comp-progress-labels" style="font-size: 0.72rem;">
                            <span style="color: #34d399; font-weight: 700;">${totalPctFat.toFixed(0)}%</span>
                            <span style="color: #60a5fa; font-weight: 700;">${totalPctExt.toFixed(0)}%</span>
                        </div>
                    </div>
                </td>
                <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">-</td>
                <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">-</td>
            </tr>
        `;

        const tfoot = document.getElementById('comp-tfoot-month');
        if (tfoot) tfoot.innerHTML = monthMasterSummaryRowHtml;

        if (!compMasterSummaryExpanded) {
            tbody.innerHTML = '';
            return;
        }

        tbody.innerHTML = html;
    }

    // Ordenão e Agrupamento da Tabela por Data
    window.sortCompDateTable = function(col) {
        if (compDateSortCol === col) {
            compDateSortDir = (compDateSortDir === 'desc') ? 'asc' : 'desc';
        } else {
            compDateSortCol = col;
            compDateSortDir = (col === 'weekday' || col === 'status' || col === 'date') ? 'asc' : 'desc';
        }
        renderCompDateTable();
    };

    window.toggleCompDateGrouping = function() {
        compDateGroupByMonth = !compDateGroupByMonth;
        const btn = document.getElementById('btn-comp-date-group-toggle');
        if (btn) {
            btn.classList.toggle('active', compDateGroupByMonth);
            btn.innerHTML = `<i class='bx ${compDateGroupByMonth ? 'bx-folder' : 'bx-list-ul'}'></i> ${compDateGroupByMonth ? 'Agrupado por M&ecirc;s' : 'Lista Corrida (Dias)'}`;
        }
        const btnExp = document.getElementById('btn-comp-date-expand-all');
        if (btnExp) {
            btnExp.style.display = compDateGroupByMonth ? 'inline-flex' : 'none';
        }
        renderCompDateTable();
    };

    window.toggleCompDateMonth = function(monthKey, event) {
        if (event) event.stopPropagation();
        if (compDateCollapsedMonths.has(monthKey)) {
            compDateCollapsedMonths.delete(monthKey);
        } else {
            compDateCollapsedMonths.add(monthKey);
        }
        renderCompDateTable();
    };

    window.toggleAllCompDateMonths = function() {
        const allMonthKeys = new Set();
        currentCompDateList.forEach(d => {
            if (d.monthKey) allMonthKeys.add(d.monthKey);
        });

        if (compDateCollapsedMonths.size === allMonthKeys.size) {
            compDateCollapsedMonths.clear();
        } else {
            allMonthKeys.forEach(k => compDateCollapsedMonths.add(k));
        }

        const label = document.getElementById('label-comp-date-expand-all');
        const icon = document.getElementById('icon-comp-date-expand-all');
        const isAllCollapsed = (allMonthKeys.size > 0 && compDateCollapsedMonths.size === allMonthKeys.size);
        if (label) label.textContent = isAllCollapsed ? 'Expandir Todos' : 'Recolher Todos';
        if (icon) icon.className = isAllCollapsed ? 'bx bx-expand-vertical' : 'bx bx-collapse-vertical';

        renderCompDateTable();
    };

    function renderCompDateTable() {
        const tbody = document.getElementById('comp-tbody-date');
        if (!tbody) return;

        // Atualizar classes e ícones dos cabeçalhos da tabela de datas
        const dateCols = ['date', 'weekday', 'fatV', 'fatQ', 'extV', 'extQ', 'totalV', 'status'];
        dateCols.forEach(col => {
            const th = document.getElementById(`th-date-${col}`);
            if (th) {
                const icon = th.querySelector('.th-sort-icon i');
                if (col === compDateSortCol) {
                    th.classList.add('active-sort');
                    if (icon) icon.className = (compDateSortDir === 'desc') ? 'bx bx-sort-down' : 'bx bx-sort-up';
                } else {
                    th.classList.remove('active-sort');
                    if (icon) icon.className = 'bx bx-sort';
                }
            }
        });

        if (currentCompDateList.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 2.5rem; color: var(--text-secondary);"><i class='bx bx-calendar-x' style="font-size: 2rem; display: block; margin-bottom: 0.5rem; opacity: 0.4;"></i>Nenhum lançamento no período selecionado.</td></tr>`;
            const summaryBadge = document.getElementById('comp-date-summary-badge');
            if (summaryBadge) summaryBadge.innerHTML = '0 meses &bull; 0 datas';
            return;
        }

        let sumDateFatV = 0, sumDateFatQ = 0, sumDateExtV = 0, sumDateExtQ = 0, sumDateTotalV = 0;
        currentCompDateList.forEach(d => {
            sumDateFatV += d.fatV || 0;
            sumDateFatQ += d.fatQ || 0;
            sumDateExtV += d.extV || 0;
            sumDateExtQ += d.extQ || 0;
            sumDateTotalV += d.totalV || 0;
        });

        const tableThead = document.querySelector('#comp-table-date thead');
        if (tableThead) tableThead.style.display = '';

        const dateToolbar = document.querySelector('.comp-date-toolbar');
        if (dateToolbar) dateToolbar.style.display = compMasterSummaryExpanded ? 'flex' : 'none';

        const dateMasterSummaryRowHtml = `
            <tr class="comp-row comp-master-summary-row" onclick="toggleCompMasterSummary()" style="cursor: pointer; background: rgba(59, 130, 246, 0.12); border-bottom: 2px solid rgba(59, 130, 246, 0.3);">
                <td class="font-mono" style="font-weight: 800; font-size: 0.80rem; white-space: nowrap; color: #fbbf24;">
                    <i class='bx ${compMasterSummaryExpanded ? 'bx-chevron-up' : 'bx-chevron-down'}' style="font-size: 1.15rem; margin-right: 4px; vertical-align: middle; color: #fbbf24;"></i>
                    <i class='bx bx-calculator' style="color: #fbbf24; margin-right: 2px;"></i> TOTAL
                </td>
                <td style="font-size: 0.76rem; color: #cbd5e1; font-weight: 600;">
                    ${currentCompDateList.length} ${currentCompDateList.length === 1 ? 'Data' : 'Datas'}
                </td>
                <td style="text-align: right; font-weight: 700; color: #34d399; font-size: 0.78rem;" class="font-mono">${formatBRL(sumDateFatV)}</td>
                <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #cbd5e1;" class="font-mono">${sumDateFatQ.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 700; color: #60a5fa; font-size: 0.78rem;" class="font-mono">${formatBRL(sumDateExtV)}</td>
                <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #cbd5e1;" class="font-mono">${sumDateExtQ.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 700; color: #fbbf24; font-size: 0.78rem;" class="font-mono">${formatBRL(sumDateTotalV)}</td>
                <td style="text-align: center;">
                    <span class="badge" style="background: rgba(251, 191, 36, 0.15); color: #fbbf24; padding: 2px 7px; border-radius: 4px; font-size: 0.72rem; font-weight: 600;">TOTAL</span>
                </td>
            </tr>
        `;

        const tfoot = document.getElementById('comp-tfoot-date');
        if (tfoot) tfoot.innerHTML = dateMasterSummaryRowHtml;

        if (!compMasterSummaryExpanded) {
            tbody.innerHTML = '';
            return;
        }

        // 1. Agrupar os itens por mês
        const monthGroupsMap = new Map();
        const monthNamesFull = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

        currentCompDateList.forEach(d => {
            let mKey = d.monthKey;
            let mLabel = d.monthLabel;
            if (!mKey) {
                const dObj = parseDateBR(d.dateStr);
                if (dObj) {
                    mKey = `${dObj.getFullYear()}-${(dObj.getMonth() + 1).toString().padStart(2, '0')}`;
                    mLabel = `${monthNamesFull[dObj.getMonth()]} / ${dObj.getFullYear()}`;
                    d.monthKey = mKey;
                    d.monthLabel = mLabel;
                } else {
                    mKey = 'OUTROS';
                    mLabel = 'Outras Datas';
                }
            }

            if (!monthGroupsMap.has(mKey)) {
                monthGroupsMap.set(mKey, {
                    monthKey: mKey,
                    monthLabel: mLabel,
                    days: [],
                    fatV: 0,
                    fatQ: 0,
                    extV: 0,
                    extQ: 0,
                    totalV: 0,
                    totalQ: 0,
                    latestTimestamp: 0
                });
            }

            const g = monthGroupsMap.get(mKey);
            g.days.push(d);
            g.fatV += d.fatV || 0;
            g.fatQ += d.fatQ || 0;
            g.extV += d.extV || 0;
            g.extQ += d.extQ || 0;
            g.totalV += d.totalV || 0;
            g.totalQ += d.totalQ || 0;
            if ((d.timestamp || 0) > g.latestTimestamp) {
                g.latestTimestamp = d.timestamp || 0;
            }
        });

        const monthGroups = Array.from(monthGroupsMap.values());

        // Atualizar contador do topo
        const summaryBadge = document.getElementById('comp-date-summary-badge');
        if (summaryBadge) {
            summaryBadge.innerHTML = `<span style="color: var(--accent-color, #3b82f6); font-weight: 600;">${monthGroups.length}</span> ${monthGroups.length === 1 ? "mês" : "meses"} &nbsp;&bull;&nbsp; <span style="color: #fbbf24; font-weight: 600;">${currentCompDateList.length}</span> ${currentCompDateList.length === 1 ? "data" : "datas"}`;
        }

        // Função comparadora para ordenar dias individuais
        const sortDaysFn = (a, b) => {
            let res = 0;
            if (compDateSortCol === 'date') {
                res = (b.timestamp || 0) - (a.timestamp || 0);
            } else if (compDateSortCol === 'weekday') {
                res = (a.weekDay || '').localeCompare(b.weekDay || '');
            } else if (compDateSortCol === 'fatV') {
                res = (b.fatV || 0) - (a.fatV || 0);
            } else if (compDateSortCol === 'fatQ') {
                res = (b.fatQ || 0) - (a.fatQ || 0);
            } else if (compDateSortCol === 'extV') {
                res = (b.extV || 0) - (a.extV || 0);
            } else if (compDateSortCol === 'extQ') {
                res = (b.extQ || 0) - (a.extQ || 0);
            } else if (compDateSortCol === 'totalV') {
                res = (b.totalV || 0) - (a.totalV || 0);
            } else if (compDateSortCol === 'status') {
                res = (a.status || '').localeCompare(b.status || '');
            }
            return (compDateSortDir === 'desc') ? res : -res;
        };

        let html = '';

        if (compDateGroupByMonth) {
            // Ordenar os grupos mensais
            monthGroups.sort((a, b) => {
                let res = 0;
                if (compDateSortCol === 'date') {
                    res = b.monthKey.localeCompare(a.monthKey);
                } else if (['fatV', 'fatQ', 'extV', 'extQ', 'totalV'].includes(compDateSortCol)) {
                    res = (b[compDateSortCol] || 0) - (a[compDateSortCol] || 0);
                } else {
                    res = b.monthKey.localeCompare(a.monthKey);
                }
                return (compDateSortDir === 'desc') ? res : -res;
            });

            // Para cada mês, ordena seus dias internos
            monthGroups.forEach(m => {
                m.days.sort(sortDaysFn);
                const isCollapsed = compDateCollapsedMonths.has(m.monthKey);

                // Determinar badge de status do mês
                let monthStatusBadge = '';
                if (m.fatV > 0 && m.extV > 0) {
                    monthStatusBadge = `<span class="badge" style="background: rgba(99, 102, 241, 0.2); color: #a5b4fc; font-size: 0.72rem; padding: 2px 7px; border-radius: 4px;">Faturado & Programado</span>`;
                } else if (m.fatV > 0) {
                    monthStatusBadge = `<span class="badge" style="background: rgba(59, 130, 246, 0.2); color: #93c5fd; font-size: 0.72rem; padding: 2px 7px; border-radius: 4px;">Somente Faturado</span>`;
                } else {
                    monthStatusBadge = `<span class="badge" style="background: rgba(16, 185, 129, 0.2); color: #6ee7b7; font-size: 0.72rem; padding: 2px 7px; border-radius: 4px;">Somente Programado</span>`;
                }

                // Linha de Cabeçalho do Mês
                html += `
                    <tr class="comp-month-group-row" onclick="toggleCompDateMonth('${m.monthKey}')" title="Clique para expandir ou recolher os dias deste mês">
                        <td style="font-weight: 700; color: #ffffff; font-size: 0.85rem;">
                            <div style="display: flex; align-items: center; gap: 0.45rem;">
                                <i class='bx ${isCollapsed ? 'bx-chevron-right' : 'bx-chevron-down'}' style="font-size: 1.15rem; color: var(--accent-color, #3b82f6);"></i>
                                <i class='bx bx-calendar' style="color: #94a3b8; font-size: 0.95rem;"></i>
                                <span>${escapeHTML(m.monthLabel)}</span>
                            </div>
                        </td>
                        <td>
                            <span class="badge" style="background: rgba(255,255,255,0.08); color: #cbd5e1; font-size: 0.72rem; padding: 2px 7px; border-radius: 4px; font-weight: 500;">
                                ${m.days.length} ${m.days.length === 1 ? 'dia' : 'dias'}
                            </span>
                        </td>
                        <td style="text-align: right; font-weight: 700; color: #34d399;" class="font-mono">${formatBRL(m.fatV)}</td>
                        <td style="text-align: right; font-weight: 600; color: #94a3b8;" class="font-mono">${m.fatQ.toLocaleString('pt-BR')}</td>
                        <td style="text-align: right; font-weight: 700; color: #60a5fa;" class="font-mono">${formatBRL(m.extV)}</td>
                        <td style="text-align: right; font-weight: 600; color: #94a3b8;" class="font-mono">${m.extQ.toLocaleString('pt-BR')}</td>
                        <td style="text-align: right; font-weight: 800; color: #fbbf24; font-size: 0.88rem;" class="font-mono">${formatBRL(m.totalV)}</td>
                        <td style="text-align: center;">${monthStatusBadge}</td>
                    </tr>
                `;

                // Linhas de cada dia do mês (se não estiver recolhido)
                if (!isCollapsed) {
                    m.days.forEach(d => {
                        let statusBadge = '';
                        if (d.status === 'Faturado e Programado') {
                            statusBadge = `<span class="badge" style="background: rgba(99, 102, 241, 0.15); color: #818cf8; font-size: 0.68rem; padding: 2px 6px; border-radius: 4px;">Faturado & Programado</span>`;
                        } else if (d.status === 'Somente Faturado') {
                            statusBadge = `<span class="badge" style="background: rgba(59, 130, 246, 0.15); color: #60a5fa; font-size: 0.68rem; padding: 2px 6px; border-radius: 4px;">Somente Faturado</span>`;
                        } else {
                            statusBadge = `<span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #34d399; font-size: 0.68rem; padding: 2px 6px; border-radius: 4px;">Somente Programado</span>`;
                        }

                        html += `
                            <tr class="comp-date-day-row">
                                <td style="padding-left: 1.8rem;">
                                    <i class='bx bx-subdirectory-right' style="color: #64748b; margin-right: 5px; font-size: 0.95rem; vertical-align: middle;"></i>
                                    <span class="font-mono text-accent" style="font-weight: 600; font-size: 0.8rem;">${escapeHTML(d.dateStr)}</span>
                                </td>
                                <td style="font-size: 0.78rem; color: var(--text-secondary);">${escapeHTML(d.weekDay)}</td>
                                <td style="text-align: right; font-weight: 600; color: #34d399;" class="font-mono">${formatBRL(d.fatV)}</td>
                                <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">${d.fatQ.toLocaleString('pt-BR')}</td>
                                <td style="text-align: right; font-weight: 600; color: #60a5fa;" class="font-mono">${formatBRL(d.extV)}</td>
                                <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">${d.extQ.toLocaleString('pt-BR')}</td>
                                <td style="text-align: right; font-weight: 700; color: #fbbf24;" class="font-mono">${formatBRL(d.totalV)}</td>
                                <td style="text-align: center;">${statusBadge}</td>
                            </tr>
                        `;
                    });
                }
            });
        } else {
            // Exibição em lista corrida contínua
            const sortedDays = [...currentCompDateList].sort(sortDaysFn);
            sortedDays.forEach(d => {
                let statusBadge = '';
                if (d.status === 'Faturado e Programado') {
                    statusBadge = `<span class="badge" style="background: rgba(99, 102, 241, 0.15); color: #818cf8; font-size: 0.68rem; padding: 2px 6px; border-radius: 4px;">Faturado & Programado</span>`;
                } else if (d.status === 'Somente Faturado') {
                    statusBadge = `<span class="badge" style="background: rgba(59, 130, 246, 0.15); color: #60a5fa; font-size: 0.68rem; padding: 2px 6px; border-radius: 4px;">Somente Faturado</span>`;
                } else {
                    statusBadge = `<span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #34d399; font-size: 0.68rem; padding: 2px 6px; border-radius: 4px;">Somente Programado</span>`;
                }

                html += `
                    <tr>
                        <td class="font-mono text-accent" style="font-weight: 600;">${escapeHTML(d.dateStr)}</td>
                        <td style="font-size: 0.78rem; color: var(--text-secondary);">${escapeHTML(d.weekDay)}</td>
                        <td style="text-align: right; font-weight: 600; color: #34d399;" class="font-mono">${formatBRL(d.fatV)}</td>
                        <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">${d.fatQ.toLocaleString('pt-BR')}</td>
                        <td style="text-align: right; font-weight: 600; color: #60a5fa;" class="font-mono">${formatBRL(d.extV)}</td>
                        <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">${d.extQ.toLocaleString('pt-BR')}</td>
                        <td style="text-align: right; font-weight: 700; color: #fbbf24;" class="font-mono">${formatBRL(d.totalV)}</td>
                        <td style="text-align: center;">${statusBadge}</td>
                    </tr>
                `;
            });
        }

        tbody.innerHTML = html;
    }

    window.switchComparisonSubTab = function(tabName) {
        currentCompSubTab = tabName;
        const btnCnpj = document.getElementById('btn-subtab-cnpj');
        const btnMonth = document.getElementById('btn-subtab-month');
        const btnDate = document.getElementById('btn-subtab-date');

        if (btnCnpj) btnCnpj.classList.toggle('active', tabName === 'cnpj');
        if (btnMonth) btnMonth.classList.toggle('active', tabName === 'month');
        if (btnDate) btnDate.classList.toggle('active', tabName === 'date');
        const btnProduct = document.getElementById('btn-subtab-product');
        if (btnProduct) btnProduct.classList.toggle('active', tabName === 'product');

        const tabCnpj = document.getElementById('comp-tab-content-cnpj');
        const tabMonth = document.getElementById('comp-tab-content-month');
        const tabDate = document.getElementById('comp-tab-content-date');
        const tabProduct = document.getElementById('comp-tab-content-product');
        const controlsBar = document.getElementById('comp-controls-bar');

        if (tabCnpj) tabCnpj.style.display = (tabName === 'cnpj') ? 'block' : 'none';
        if (tabMonth) tabMonth.style.display = (tabName === 'month') ? 'block' : 'none';
        if (tabDate) tabDate.style.display = (tabName === 'date') ? 'block' : 'none';
        if (tabProduct) tabProduct.style.display = (tabName === 'product') ? 'block' : 'none';
        if (controlsBar) controlsBar.style.display = (tabName === 'cnpj' && compMasterSummaryExpanded) ? 'flex' : 'none';
        const dateToolbar = document.querySelector('.comp-date-toolbar');
        if (dateToolbar) dateToolbar.style.display = (tabName === 'date' && compMasterSummaryExpanded) ? 'flex' : 'none';
        const prodToolbar = document.querySelector('.comp-product-toolbar');
        if (prodToolbar) prodToolbar.style.display = (tabName === 'product' && compMasterSummaryExpanded) ? 'flex' : 'none';
    };

    window.onComparisonSearchInput = function(val) {
        currentCompSearch = val || '';
        renderCompCnpjTable();
    };

    window.onComparisonSortChange = function(sortVal) {
        currentCompSort = sortVal || 'total_desc';
        if (sortVal === 'total_desc') {
            compCnpjSortCol = 'totalV';
            compCnpjSortDir = 'desc';
        } else if (sortVal === 'fat_desc') {
            compCnpjSortCol = 'fatV';
            compCnpjSortDir = 'desc';
        } else if (sortVal === 'ext_desc') {
            compCnpjSortCol = 'extV';
            compCnpjSortDir = 'desc';
        } else if (sortVal === 'pct_fat_desc') {
            compCnpjSortCol = 'pctFat';
            compCnpjSortDir = 'desc';
        } else if (sortVal === 'pct_ext_desc') {
            compCnpjSortCol = 'pctExt';
            compCnpjSortDir = 'desc';
        }
        renderCompCnpjTable();
    };

    window.toggleCompDetail = function(cnpjKey) {
        if (compExpandedCnpjs.has(cnpjKey)) {
            compExpandedCnpjs.delete(cnpjKey);
        } else {
            compExpandedCnpjs.add(cnpjKey);
        }
        renderCompCnpjTable();
    };

    window.exportComparisonToExcel = function() {
        if (!window.XLSX) {
            window.showNotification('Biblioteca Excel não disponível.', 'error');
    
        }

        try {
            const wb = XLSX.utils.book_new();

            // 1. Aba Por CNPJ
            const cnpjExportRows = currentCompCnpjList.map(c => ({
                'CNPJ': c.cnpjFormatted,
                'Nome Fantasia': c.fantasia,
                'Razão Social': c.razao,
                'Cidade': c.cidade,
                'Rede / Grupo': c.rede,
                'Faturamento Realizado (R$)': c.fatV,
                'Peças Faturadas': c.fatQ,
                'A Entregar / Carteira (R$)': c.extV,
                'Peças A Entregar': c.extQ,
                'Total Geral Previsto (R$)': c.totalV,
                'Total Peças': c.totalQ,
                '% Faturado': +(c.pctFat.toFixed(2)),
                '% A Entregar': +(c.pctExt.toFixed(2))
            }));
            const wsCnpj = XLSX.utils.json_to_sheet(cnpjExportRows);
            XLSX.utils.book_append_sheet(wb, wsCnpj, 'Confronto por CNPJ');

            // 2. Aba Por Mês
            const monthExportRows = currentCompMonthList.map(m => ({
                'Mês / Ano': m.label,
                'Faturamento Realizado (R$)': m.fatV,
                'Peças Faturadas': m.fatQ,
                'A Entregar (R$)': m.extV,
                'Peças A Entregar': m.extQ,
                'Total Consolidado (R$)': m.totalV,
                'Total Peças': m.totalQ,
                '% Faturado': +(m.pctFat.toFixed(2)),
                '% A Entregar': +(m.pctExt.toFixed(2)),
                'Lojas Faturadas': m.fatStoresCount,
                'Lojas em Carteira': m.extStoresCount
            }));
            const wsMonth = XLSX.utils.json_to_sheet(monthExportRows);
            XLSX.utils.book_append_sheet(wb, wsMonth, 'Confronto Mensal');

            // 3. Aba Por Data
            const dateExportRows = currentCompDateList.map(d => ({
                'Data': d.dateStr,
                'Dia da Semana': d.weekDay,
                'Mês / Ano': d.monthLabel || '',
                'Faturamento no Dia (R$)': d.fatV,
                'Peças Faturadas': d.fatQ,
                'A Entregar no Dia (R$)': d.extV,
                'Peças A Entregar': d.extQ,
                'Total do Dia (R$)': d.totalV,
                'Status': d.status
            }));
            const wsDate = XLSX.utils.json_to_sheet(dateExportRows);
            XLSX.utils.book_append_sheet(wb, wsDate, 'Confronto Diário');

            // 4. Aba Por Produto (SKU)
            const prodExportRows = currentCompProductList.map(p => ({
                'Código / Referência': p.code,
                'Descrição': p.desc,
                'Cor': p.cor || '',
                'Sub-Grupo': p.sub,
                'Divisão / Classe': p.cl,
                'Faturamento Realizado (R$)': p.fatV,
                'Peças Faturadas': p.fatQ,
                'A Entregar (R$)': p.extV,
                'Peças A Entregar': p.extQ,
                'Total Previsto (R$)': p.totalV,
                'Total Peças': p.totalQ,
                '% Faturado': +(p.pctFat.toFixed(2)),
                '% A Entregar': +(p.pctExt.toFixed(2)),
                'Status': p.status
            }));
            const wsProd = XLSX.utils.json_to_sheet(prodExportRows);
            XLSX.utils.book_append_sheet(wb, wsProd, 'Confronto por Produto');

            const now = new Date();
            const dateSuffix = `${now.getFullYear()}${(now.getMonth()+1).toString().padStart(2,'0')}${now.getDate().toString().padStart(2,'0')}`;
            XLSX.writeFile(wb, `NEW_ERA_CONFRONTO_A_ENTREGAR_X_FATURAMENTO_${dateSuffix}.xlsx`);
            window.showNotification('Confronto exportado com sucesso para Excel!', 'success');
        } catch (err) {
            console.error('Erro ao exportar confronto para Excel:', err);
            window.showNotification('Erro ao exportar: ' + err.message, 'error');
        }
    };

    // ==========================================================================
    // 5. CONFRONTO: DESEMPENHO DE PRODUTOS & SUB-ABA DE PRODUTOS
    // ==========================================================================

    window.sortCompProductTable = function(col) {
        if (compProductSortCol === col) {
            compProductSortDir = (compProductSortDir === 'desc') ? 'asc' : 'desc';
        } else {
            compProductSortCol = col;
            compProductSortDir = ['code', 'desc', 'sub', 'cl', 'status'].includes(col) ? 'asc' : 'desc';
        }
        renderCompProductTable();
    };

    window.onComparisonProductSearchInput = function(val) {
        currentCompProductSearch = val || '';
        renderCompProductTable();
    };

    window.onComparisonProductSortChange = function(val) {
        currentCompProductSort = val || 'total_desc';
        if (val === 'total_desc') { compProductSortCol = 'totalV'; compProductSortDir = 'desc'; }
        else if (val === 'fat_desc') { compProductSortCol = 'fatV'; compProductSortDir = 'desc'; }
        else if (val === 'ext_desc') { compProductSortCol = 'extV'; compProductSortDir = 'desc'; }
        else if (val === 'qty_desc') { compProductSortCol = 'totalQ'; compProductSortDir = 'desc'; }
        else if (val === 'pct_fat_desc') { compProductSortCol = 'pctFat'; compProductSortDir = 'desc'; }
        else if (val === 'pct_ext_desc') { compProductSortCol = 'pctExt'; compProductSortDir = 'desc'; }
        else if (val === 'name_asc') { compProductSortCol = 'code'; compProductSortDir = 'asc'; }
        renderCompProductTable();
    };

    window.setCompRankingLimit = function(val) {
        compRankingDisplayLimit = (val === 'all') ? 'all' : parseInt(val, 10);
        renderCompProductRankings(currentCompProductList, lastCompFilteredBilling, lastCompFilteredExtrato, buildClientsMap());
    };

    function renderCompProductTable() {
        const tbody = document.getElementById('comp-tbody-product');
        const tfoot = document.getElementById('comp-tfoot-product');
        const badge = document.getElementById('comp-product-summary-badge');
        if (!tbody) return;

        // Atualizar headers visuais de ordenão
        document.querySelectorAll('#comp-table-product th.sortable').forEach(th => {
            th.classList.remove('active-sort');
            const icon = th.querySelector('.th-sort-icon i');
            if (icon) icon.className = 'bx bx-sort';
        });
        const activeTh = document.getElementById(`th-prod-${compProductSortCol}`);
        if (activeTh) {
            activeTh.classList.add('active-sort');
            const icon = activeTh.querySelector('.th-sort-icon i');
            if (icon) icon.className = (compProductSortDir === 'desc') ? 'bx bx-sort-down' : 'bx bx-sort-up';
        }

        let filtered = [...currentCompProductList];
        if (currentCompProductSearch) {
            const qText = currentCompProductSearch.trim().toLowerCase();
            filtered = filtered.filter(p => {
                return (p.code && p.code.toLowerCase().includes(qText)) ||
                       (p.desc && p.desc.toLowerCase().includes(qText)) ||
                       (p.sub && p.sub.toLowerCase().includes(qText)) ||
                       (p.cl && p.cl.toLowerCase().includes(qText)) ||
                       (p.cor && p.cor.toLowerCase().includes(qText)) || (p.corNome && p.corNome.toLowerCase().includes(qText));
            });
        }

        filtered.sort((a, b) => {
            let res = 0;
            if (['code', 'desc', 'sub', 'cl', 'status'].includes(compProductSortCol)) {
                res = (a[compProductSortCol] || '').localeCompare(b[compProductSortCol] || '');
            } else {
                res = (a[compProductSortCol] || 0) - (b[compProductSortCol] || 0);
            }
            return (compProductSortDir === 'desc') ? -res : res;
        });

        if (badge) {
            const fatCount = currentCompProductList.filter(p => p.fatV > 0).length;
            const extCount = currentCompProductList.filter(p => p.extV > 0).length;
            badge.textContent = `${filtered.length} Produtos (${fatCount} Fat • ${extCount} Carteira)`;
        }

        if (filtered.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="12" style="text-align: center; padding: 2.5rem 1rem; color: var(--text-secondary);">
                        <i class='bx bx-search-alt' style="font-size: 2.2rem; display: block; margin-bottom: 0.5rem; opacity: 0.5;"></i>
                        Nenhum produto ou referência encontrado para a busca selecionada.
                    </td>
                </tr>
            `;
            if (tfoot) tfoot.innerHTML = '';
            return;
        }

        let sumFatV = 0, sumFatQ = 0, sumExtV = 0, sumExtQ = 0, sumTotalV = 0, sumTotalQ = 0;

        let rowsHtml = '';
        filtered.forEach(p => {
            sumFatV += p.fatV;
            sumFatQ += p.fatQ;
            sumExtV += p.extV;
            sumExtQ += p.extQ;
            sumTotalV += p.totalV;
            sumTotalQ += p.totalQ;

            const urls = getProductImageUrls(p.code, p.cor);
            const thumbHtml = urls.primaryUrl ? `
                <div class="ranking-product-thumb-container" onclick="openProductImageModal('${escapeHTML(p.code)}', '${escapeHTML(p.cor || '')}', '${escapeHTML(p.desc)}')" title="Clique para ampliar foto" style="width: 38px; height: 38px; margin: 0 auto;">
                    <img class="ranking-product-thumb-img" src="${urls.primaryUrl}" alt="${escapeHTML(p.desc)}" loading="lazy" ${urls.fallbacks && urls.fallbacks.length > 0 ? `data-fallbacks="${urls.fallbacks.join('|')}"` : ''} onerror="onRankingProductImgError(this)" />
                    <div class="ranking-product-thumb-placeholder" style="display: none;"><i class='bx bx-image-alt'></i></div>
                </div>
            ` : `
                <div class="ranking-product-thumb-container" style="width: 38px; height: 38px; margin: 0 auto;">
                    <div class="ranking-product-thumb-placeholder" style="display: flex;"><i class='bx bx-purchase-tag-alt'></i></div>
                </div>
            `;

            const refDisplay = p.code ? `<span style="font-weight: 700; color: #f8fafc; font-family: monospace;">${escapeHTML(p.code)}</span>` : '';
            const corDisplay = p.cor ? `<span style="font-size: 0.72rem; color: #818cf8; margin-left: 6px; font-weight: 600; background: rgba(99, 102, 241, 0.15); padding: 1px 6px; border-radius: 4px;">Cor: ${escapeHTML(p.cor)}${p.corNome ? ' (' + escapeHTML(p.corNome) + ')' : ''}</span>` : '';

            rowsHtml += `
                <tr class="comp-row">
                    <td style="text-align: center; vertical-align: middle; padding: 0.4rem;">${thumbHtml}</td>
                    <td>
                        <div style="display: flex; align-items: center; flex-wrap: wrap;">${refDisplay}${corDisplay}</div>
                        <div style="font-size: 0.74rem; color: var(--text-secondary); max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHTML(p.desc)}">${escapeHTML(p.desc)}</div>
                    </td>
                    <td style="font-size: 0.78rem; color: #cbd5e1;">${escapeHTML(p.sub || '-')}</td>
                    <td style="font-size: 0.78rem; color: #94a3b8;"><span style="background: rgba(255,255,255,0.05); padding: 2px 6px; border-radius: 4px;">${escapeHTML(p.cl || '-')}</span></td>
                    <td style="text-align: right; font-weight: 600; color: #34d399;" class="font-mono">${formatBRL(p.fatV)}</td>
                    <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">${p.fatQ.toLocaleString('pt-BR')}</td>
                    <td style="text-align: right; font-weight: 600; color: #60a5fa;" class="font-mono">${formatBRL(p.extV)}</td>
                    <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">${p.extQ.toLocaleString('pt-BR')}</td>
                    <td style="text-align: right; font-weight: 700; color: #fbbf24;" class="font-mono">${formatBRL(p.totalV)}</td>
                    <td style="text-align: right; font-weight: 600; color: #f8fafc;" class="font-mono">${p.totalQ.toLocaleString('pt-BR')}</td>
                    <td>
                        <div class="comp-progress-wrap">
                            <div class="comp-progress-bar">
                                <div class="comp-bar-fat" style="width: ${p.pctFat.toFixed(1)}%;" title="Faturado: ${p.pctFat.toFixed(1)}%"></div>
                                <div class="comp-bar-ext" style="width: ${p.pctExt.toFixed(1)}%;" title="A Entregar: ${p.pctExt.toFixed(1)}%"></div>
                            </div>
                            <div class="comp-progress-labels">
                                <span style="color: #34d399;">${p.pctFat.toFixed(0)}% Fat</span>
                                <span style="color: #60a5fa;">${p.pctExt.toFixed(0)}% Entr</span>
                            </div>
                        </div>
                    </td>
                    <td style="text-align: center;">
                        <span class="comp-badge-status ${p.statusClass}">${escapeHTML(p.status)}</span>
                    </td>
                </tr>
            `;
        });
        const tableThead = document.querySelector('#comp-table-product thead');
        if (tableThead) tableThead.style.display = '';

        const productToolbar = document.querySelector('.comp-product-toolbar');
        if (productToolbar) productToolbar.style.display = compMasterSummaryExpanded ? 'flex' : 'none';

        const overallPctFat = sumTotalV > 0 ? (sumFatV / sumTotalV * 100) : 0;
        const overallPctExt = sumTotalV > 0 ? (sumExtV / sumTotalV * 100) : 0;

        const prodMasterSummaryRowHtml = `
            <tr class="comp-row comp-master-summary-row" onclick="toggleCompMasterSummary()" style="cursor: pointer; background: rgba(59, 130, 246, 0.12); border-bottom: 2px solid rgba(59, 130, 246, 0.3);">
                <td colspan="4" style="font-weight: 800; font-size: 0.80rem; white-space: nowrap; color: #fbbf24;">
                    <i class='bx ${compMasterSummaryExpanded ? 'bx-chevron-up' : 'bx-chevron-down'}' style="font-size: 1.15rem; margin-right: 4px; vertical-align: middle; color: #fbbf24;"></i>
                    <i class='bx bx-calculator' style="color: #fbbf24; margin-right: 2px;"></i> TOTAL (${filtered.length} ${filtered.length === 1 ? 'PRODUTO' : 'PRODUTOS'})
                </td>
                <td style="text-align: right; font-weight: 700; color: #34d399; font-size: 0.78rem;" class="font-mono">${formatBRL(sumFatV)}</td>
                <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #cbd5e1;" class="font-mono">${sumFatQ.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 700; color: #60a5fa; font-size: 0.78rem;" class="font-mono">${formatBRL(sumExtV)}</td>
                <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #cbd5e1;" class="font-mono">${sumExtQ.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 700; color: #fbbf24; font-size: 0.78rem;" class="font-mono">${formatBRL(sumTotalV)}</td>
                <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #cbd5e1;" class="font-mono">${sumTotalQ.toLocaleString('pt-BR')}</td>
                <td>
                    <div class="comp-progress-wrap">
                        <div class="comp-progress-bar">
                            <div class="comp-bar-fat" style="width: ${overallPctFat.toFixed(1)}%;"></div>
                            <div class="comp-bar-ext" style="width: ${overallPctExt.toFixed(1)}%;"></div>
                        </div>
                        <div class="comp-progress-labels" style="font-size: 0.72rem;">
                            <span style="color: #34d399; font-weight: 700;">${overallPctFat.toFixed(0)}%</span>
                            <span style="color: #60a5fa; font-weight: 700;">${overallPctExt.toFixed(0)}%</span>
                        </div>
                    </div>
                </td>
                <td style="text-align: center;">
                    <span class="badge" style="background: rgba(251, 191, 36, 0.15); color: #fbbf24; padding: 2px 7px; border-radius: 4px; font-size: 0.72rem; font-weight: 600;">TOTAL</span>
                </td>
            </tr>
        `;

        if (tfoot) tfoot.innerHTML = prodMasterSummaryRowHtml;

        if (!compMasterSummaryExpanded) {
            tbody.innerHTML = '';
            return;
        }

        tbody.innerHTML = rowsHtml;
    }

    function updateCompProductKpis(productList) {
        const container = document.getElementById('comp-product-kpis-grid');
        if (!container) return;

        const totalSkus = productList.length;
        const skusFat = productList.filter(p => p.fatV > 0 || p.fatQ > 0).length;
        const skusExt = productList.filter(p => p.extV > 0 || p.extQ > 0).length;
        const skusCompleted = productList.filter(p => p.fatV > 0 && p.extV === 0).length;

        let totalFatQ = 0, totalExtQ = 0, totalFatV = 0, totalExtV = 0;
        productList.forEach(p => {
            totalFatQ += p.fatQ;
            totalExtQ += p.extQ;
            totalFatV += p.fatV;
            totalExtV += p.extV;
        });
        const totalPieces = totalFatQ + totalExtQ;
        const pctPiecesFat = totalPieces > 0 ? (totalFatQ / totalPieces * 100) : 0;
        const pctPiecesExt = totalPieces > 0 ? (totalExtQ / totalPieces * 100) : 0;
        const pctSkusFat = totalSkus > 0 ? (skusFat / totalSkus * 100) : 0;

        // Top Produto Faturado
        const sortedByFat = [...productList].sort((a, b) => b.fatV - a.fatV);
        const topFatProd = sortedByFat.length > 0 && sortedByFat[0].fatV > 0 ? sortedByFat[0] : null;

        // Top Produto a Entregar
        const sortedByExt = [...productList].sort((a, b) => b.extV - a.extV);
        const topExtProd = sortedByExt.length > 0 && sortedByExt[0].extV > 0 ? sortedByExt[0] : null;

        const renderHeroThumb = (p) => {
            if (!p) return '';
            const urls = getProductImageUrls(p.code, p.cor);
            if (urls.primaryUrl) {
                return `
                    <img class="comp-product-hero-thumb" src="${urls.primaryUrl}" alt="${escapeHTML(p.desc)}" onclick="openProductImageModal('${escapeHTML(p.code)}', '${escapeHTML(p.cor || '')}', '${escapeHTML(p.desc)}')" title="Clique para ampliar foto" ${urls.fallbacks && urls.fallbacks.length > 0 ? `data-fallbacks="${urls.fallbacks.join('|')}"` : ''} onerror="onRankingProductImgError(this)" />
                `;
            }
            return `<div class="comp-product-hero-placeholder"><i class='bx bx-purchase-tag-alt'></i></div>`;
        };

        const heroFatHtml = topFatProd ? `
            <div class="comp-product-hero-card">
                ${renderHeroThumb(topFatProd)}
                <div class="comp-product-hero-info">
                    <div class="comp-product-hero-code">${escapeHTML(topFatProd.code)} ${topFatProd.cor ? `<span style="font-size: 0.72rem; color: #34d399; font-weight: normal;">(${escapeHTML(topFatProd.cor)})</span>` : ''}</div>
                    <div class="comp-product-hero-desc" title="${escapeHTML(topFatProd.desc)}">${escapeHTML(topFatProd.desc)}</div>
                    <div class="comp-product-hero-val" style="color: #34d399;">
                        <span>${formatBRL(topFatProd.fatV)}</span>
                        <span style="font-size: 0.74rem; color: var(--text-secondary); font-weight: normal;">• ${topFatProd.fatQ.toLocaleString('pt-BR')} pçs</span>
                    </div>
                </div>
            </div>
        ` : `<div style="color: var(--text-secondary); font-size: 0.82rem; padding: 0.75rem 0;">Nenhum produto faturado no período.</div>`;

        const heroExtHtml = topExtProd ? `
            <div class="comp-product-hero-card">
                ${renderHeroThumb(topExtProd)}
                <div class="comp-product-hero-info">
                    <div class="comp-product-hero-code">${escapeHTML(topExtProd.code)} ${topExtProd.cor ? `<span style="font-size: 0.72rem; color: #60a5fa; font-weight: normal;">(${escapeHTML(topExtProd.cor)})</span>` : ''}</div>
                    <div class="comp-product-hero-desc" title="${escapeHTML(topExtProd.desc)}">${escapeHTML(topExtProd.desc)}</div>
                    <div class="comp-product-hero-val" style="color: #60a5fa;">
                        <span>${formatBRL(topExtProd.extV)}</span>
                        <span style="font-size: 0.74rem; color: var(--text-secondary); font-weight: normal;">• ${topExtProd.extQ.toLocaleString('pt-BR')} pçs</span>
                    </div>
                </div>
            </div>
        ` : `<div style="color: var(--text-secondary); font-size: 0.82rem; padding: 0.75rem 0;">Nenhum pedido em carteira no período.</div>`;

        container.innerHTML = `
            <!-- KPI 1: Mix de SKUs -->
            <div class="kpi-card highlight-purple">
                <div class="kpi-header">
                    <span class="kpi-title">Mix de SKUs (Referências)</span>
                    <div class="kpi-icon-badge"><i class='bx bx-barcode'></i></div>
                </div>
                <div class="kpi-value-container">
                    <div class="kpi-value font-mono">${totalSkus.toLocaleString('pt-BR')} SKUs</div>
                </div>
                <div class="kpi-footer" style="flex-direction: column; align-items: flex-start; gap: 0.35rem;">
                    <div style="font-size: 0.78rem; color: var(--text-secondary);">
                        <span style="color: #34d399; font-weight: 600;">${skusFat} faturados (${pctSkusFat.toFixed(0)}%)</span> &bull; 
                        <span style="color: #60a5fa; font-weight: 600;">${skusExt} em carteira</span>
                    </div>
                    <div style="font-size: 0.73rem; color: var(--text-secondary);">
                        ${skusCompleted} SKUs já 100% concluídos
                    </div>
                </div>
            </div>

            <!-- KPI 2: Volume Físico de Peças -->
            <div class="kpi-card highlight-amber">
                <div class="kpi-header">
                    <span class="kpi-title">Peças Programadas vs Faturadas</span>
                    <div class="kpi-icon-badge"><i class='bx bx-package'></i></div>
                </div>
                <div class="kpi-value-container">
                    <div class="kpi-value font-mono" style="font-size: 1.35rem;">${totalFatQ.toLocaleString('pt-BR')} <span style="font-size: 0.88rem; color: var(--text-secondary); font-weight: normal;">/ ${totalPieces.toLocaleString('pt-BR')} pçs</span></div>
                </div>
                <div class="kpi-footer" style="flex-direction: column; align-items: stretch; gap: 0.4rem;">
                    <div class="comp-progress-wrap" style="width: 100%;">
                        <div class="comp-progress-bar">
                            <div class="comp-bar-fat" style="width: ${pctPiecesFat.toFixed(1)}%;"></div>
                            <div class="comp-bar-ext" style="width: ${pctPiecesExt.toFixed(1)}%;"></div>
                        </div>
                        <div class="comp-progress-labels">
                            <span style="color: #34d399; font-weight: 600;">${pctPiecesFat.toFixed(1)}% Realizado</span>
                            <span style="color: #60a5fa; font-weight: 600;">${pctPiecesExt.toFixed(1)}% A Entregar</span>
                        </div>
                    </div>
                </div>
            </div>

            <!-- KPI 3: Top Produto Faturado -->
            <div class="kpi-card highlight-emerald">
                <div class="kpi-header">
                    <span class="kpi-title">Top Produto Faturado</span>
                    <span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #34d399; font-size: 0.68rem; padding: 2px 7px;">Líder Faturamento</span>
                </div>
                ${heroFatHtml}
            </div>

            <!-- KPI 4: Top Produto a Entregar -->
            <div class="kpi-card highlight-blue">
                <div class="kpi-header">
                    <span class="kpi-title">Top Produto a Entregar (Carteira)</span>
                    <span class="badge" style="background: rgba(59, 130, 246, 0.15); color: #60a5fa; font-size: 0.68rem; padding: 2px 7px;">Maior Demanda</span>
                </div>
                ${heroExtHtml}
            </div>
        `;
        ensureKpiEyeButtons();
    }

    function renderCompProductRankings(productList, bData, eData, clientsMap) {
        const prodContainer = document.getElementById('comp-ranking-products-container');
        const subContainer = document.getElementById('comp-ranking-subgroups-container');
        const classContainer = document.getElementById('comp-ranking-classes-container');
        const ordersContainer = document.getElementById('comp-ranking-orders-container');

        const limit = (compRankingDisplayLimit === 'all') ? productList.length : compRankingDisplayLimit;

        // 1. Top Produtos no Confronto
        if (prodContainer) {
            const sorted = [...productList].sort((a, b) => b.totalV - a.totalV).slice(0, limit);
            if (sorted.length === 0) {
                prodContainer.innerHTML = '<div style="text-align: center; padding: 2rem; color: var(--text-secondary); font-size: 0.85rem;">Nenhum produto encontrado.</div>';
            } else {
                let html = '<div class="ranking-items-list" style="max-height: 480px; overflow-y: auto; padding-right: 4px;">';
                sorted.forEach((item, idx) => {
                    const pos = idx + 1;
                    const posBadgeClass = pos === 1 ? 'pos-1' : (pos === 2 ? 'pos-2' : (pos === 3 ? 'pos-3' : 'pos-other'));
                    const pInfo = getPedidoInfoForNf(item.rawNf || item.name);
                    const pedBadge = (pInfo && pInfo.ped) 
                        ? `<span class="badge-ped-link" style="margin-left: 6px;"><i class='bx bx-purchase-tag'></i> Ped: ${escapeHTML(pInfo.ped)}${pInfo.pedExt ? ' (Ext: ' + escapeHTML(pInfo.pedExt) + ')' : ''}</span>`
                        : '';
                    const urls = getProductImageUrls(item.code, item.cor);
                    const thumbHtml = urls.primaryUrl ? `
                        <div class="ranking-product-thumb-container" onclick="openProductImageModal('${escapeHTML(item.code)}', '${escapeHTML(item.cor || '')}', '${escapeHTML(item.desc)}')" title="Clique para ampliar foto">
                            <img class="ranking-product-thumb-img" src="${urls.primaryUrl}" alt="${escapeHTML(item.desc)}" loading="lazy" ${urls.fallbacks && urls.fallbacks.length > 0 ? `data-fallbacks="${urls.fallbacks.join('|')}"` : ''} onerror="onRankingProductImgError(this)" />
                            <div class="ranking-product-thumb-placeholder" style="display: none;"><i class='bx bx-image-alt'></i></div>
                        </div>
                    ` : `
                        <div class="ranking-product-thumb-container"><div class="ranking-product-thumb-placeholder" style="display: flex;"><i class='bx bx-purchase-tag-alt'></i></div></div>
                    `;

                    const prodGross = (item.totalV || 0) + (item.cancV || 0);
                    const prodPctFat = prodGross > 0 ? (item.fatV / prodGross * 100) : 0;
                    const prodPctExt = prodGross > 0 ? (item.extV / prodGross * 100) : 0;
                    const prodPctCanc = prodGross > 0 ? ((item.cancV || 0) / prodGross * 100) : 0;

                    html += `
                        <div class="ranking-row-item">
                            <div class="ranking-row-top">
                                <div class="ranking-item-left">
                                    <span class="ranking-pos-badge ${posBadgeClass}">${pos}º</span>
                                    ${thumbHtml}
                                    <div class="ranking-item-info">
                                        <span class="ranking-item-name" title="${escapeHTML(item.desc)}">${escapeHTML(item.desc)}</span>
                                        <div style="margin-top: 2px;">
                                            <span class="ranking-item-sub font-mono">${escapeHTML(item.code)}${item.cor ? ` &bull; Cor: ${escapeHTML(item.cor)}` : ''} &bull; ${escapeHTML(item.sub || '')}</span>
                                        </div>
                                    </div>
                                </div>
                                <div class="ranking-item-right comp-rank-split-val">
                                    <span class="val-tot">${formatBRL(item.totalV)}</span>
                                    <div class="comp-rank-split-sub">
                                        <span class="val-fat" style="color: #34d399;">Fat: ${formatBRL(item.fatV)} (${(item.fatQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                        <span class="val-ext" style="color: #60a5fa;">Entr: ${formatBRL(item.extV)} (${(item.extQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                        ${item.cancV > 0 ? `<span class="val-canc" style="color: #f87171; font-weight: 600;"><i class='bx bx-x-circle'></i> Canc: ${formatBRL(item.cancV)} (${(item.cancQ || 0).toLocaleString('pt-BR')} pçs)</span>` : ''}
                                        ${item.embQ > 0 ? `<span class="val-emb" style="color: #38bdf8; font-weight: 600;"><i class='bx bx-package'></i> Emb: ${(item.embQ || 0).toLocaleString('pt-BR')} pçs</span>` : ''}
                                    </div>
                                </div>
                            </div>
                            <div class="comp-progress-wrap" style="margin-top: 5px;">
                                <div class="comp-progress-bar">
                                    <div class="comp-bar-fat" style="width: ${prodPctFat.toFixed(1)}%; background: #10b981;" title="Faturado: ${prodPctFat.toFixed(1)}%"></div>
                                    <div class="comp-bar-ext" style="width: ${prodPctExt.toFixed(1)}%; background: #3b82f6;" title="A Entregar: ${prodPctExt.toFixed(1)}%"></div>
                                    <div class="comp-bar-canc" style="width: ${prodPctCanc.toFixed(1)}%; background: #ef4444;" title="Cancelado: ${prodPctCanc.toFixed(1)}%"></div>
                                </div>
                                <div class="comp-progress-labels">
                                    <span style="color: #34d399; font-size: 0.72rem; font-weight: 500; white-space: nowrap;">${prodPctFat.toFixed(0)}% Fat (${(item.fatQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                    <span style="color: #60a5fa; font-size: 0.72rem; font-weight: 500; white-space: nowrap;">${prodPctExt.toFixed(0)}% Entr (${(item.extQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                    ${item.cancV > 0 ? `<span style="color: #f87171; font-size: 0.72rem; font-weight: 500; white-space: nowrap;">${prodPctCanc.toFixed(0)}% Canc (${(item.cancQ || 0).toLocaleString('pt-BR')} pçs)</span>` : ''}
                                </div>
                            </div>
                        </div>
                    `;
                });
                html += '</div>';
                prodContainer.innerHTML = html;
            }
        }

        // 2. Top Grupos de Produto (Consolidado direto de Faturamento e Extrato)
        if (subContainer) {
            const subMap = {};
            (bData || []).forEach(item => {
                const s = (item.sub || 'Não Definido').trim();
                if (!subMap[s]) subMap[s] = { name: s, fatV: 0, fatQ: 0, extV: 0, extQ: 0, cancV: 0, cancQ: 0 };
                subMap[s].fatV += (item.v || 0);
                subMap[s].fatQ += (item.q || 0);
            });
            (eData || []).forEach(item => {
                const s = (item.sub || 'Não Definido').trim();
                if (!subMap[s]) subMap[s] = { name: s, fatV: 0, fatQ: 0, extV: 0, extQ: 0, cancV: 0, cancQ: 0 };
                subMap[s].extV += (item.v || 0);
                subMap[s].extQ += (item.q || 0);
                subMap[s].cancV += (item.vc || 0);
                subMap[s].cancQ += (item.qc || 0);
            });
            const subSorted = Object.values(subMap).map(s => {
                const totalV = s.fatV + s.extV;
                const totalQ = s.fatQ + s.extQ;
                const grossV = totalV + (s.cancV || 0);
                const pctFat = grossV > 0 ? (s.fatV / grossV * 100) : 0;
                const pctExt = grossV > 0 ? (s.extV / grossV * 100) : 0;
                const pctCanc = grossV > 0 ? ((s.cancV || 0) / grossV * 100) : 0;
                return { ...s, totalV, totalQ, grossV, pctFat, pctExt, pctCanc };
            }).sort((a, b) => b.totalV - a.totalV).slice(0, limit);

            let html = '<div class="ranking-items-list" style="max-height: 480px; overflow-y: auto; padding-right: 4px;">';
            subSorted.forEach((item, idx) => {
                const pos = idx + 1;
                const posBadgeClass = pos === 1 ? 'pos-1' : (pos === 2 ? 'pos-2' : (pos === 3 ? 'pos-3' : 'pos-other'));
                html += `
                    <div class="ranking-row-item">
                        <div class="ranking-row-top">
                            <div class="ranking-item-left">
                                <span class="ranking-pos-badge ${posBadgeClass}">${pos}º</span>
                                <div class="ranking-item-info">
                                    <span class="ranking-item-name">${escapeHTML(item.name)}</span>
                                    <span class="ranking-item-sub">${item.totalQ.toLocaleString('pt-BR')} peças previstas</span>
                                </div>
                            </div>
                            <div class="ranking-item-right comp-rank-split-val">
                                <span class="val-tot">${formatBRL(item.totalV)}</span>
                                <div class="comp-rank-split-sub">
                                    <span class="val-fat" style="color: #34d399;">Fat: ${formatBRL(item.fatV)} (${(item.fatQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                    <span class="val-ext" style="color: #60a5fa;">Entr: ${formatBRL(item.extV)} (${(item.extQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                    ${item.cancV > 0 ? `<span class="val-canc" style="color: #f87171; font-weight: 600;"><i class='bx bx-x-circle'></i> Canc: ${formatBRL(item.cancV)} (${(item.cancQ || 0).toLocaleString('pt-BR')} pçs)</span>` : ''}
                                </div>
                            </div>
                        </div>
                        <div class="comp-progress-wrap" style="margin-top: 5px;">
                            <div class="comp-progress-bar">
                                <div class="comp-bar-fat" style="width: ${item.pctFat.toFixed(1)}%; background: #10b981;" title="Faturado: ${item.pctFat.toFixed(1)}%"></div>
                                <div class="comp-bar-ext" style="width: ${item.pctExt.toFixed(1)}%; background: #3b82f6;" title="A Entregar: ${item.pctExt.toFixed(1)}%"></div>
                                <div class="comp-bar-canc" style="width: ${item.pctCanc.toFixed(1)}%; background: #ef4444;" title="Cancelado: ${item.pctCanc.toFixed(1)}%"></div>
                            </div>
                            <div class="comp-progress-labels">
                                <span style="color: #34d399; font-size: 0.72rem; font-weight: 500; white-space: nowrap;">${item.pctFat.toFixed(0)}% Fat (${(item.fatQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                <span style="color: #60a5fa; font-size: 0.72rem; font-weight: 500; white-space: nowrap;">${item.pctExt.toFixed(0)}% Entr (${(item.extQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                ${item.cancV > 0 ? `<span style="color: #f87171; font-size: 0.72rem; font-weight: 500; white-space: nowrap;">${item.pctCanc.toFixed(0)}% Canc (${(item.cancQ || 0).toLocaleString('pt-BR')} pçs)</span>` : ''}
                            </div>
                        </div>
                    </div>
                `;
            });
            html += '</div>';
            subContainer.innerHTML = html;
        }

        // 3. Top Divisão / Classe (Consolidado direto de Faturamento e Extrato)
        if (classContainer) {
            const classMap = {};
            (bData || []).forEach(item => {
                const c = (item.cl || 'Outros').trim();
                if (!classMap[c]) classMap[c] = { name: c, fatV: 0, fatQ: 0, extV: 0, extQ: 0, cancV: 0, cancQ: 0 };
                classMap[c].fatV += (item.v || 0);
                classMap[c].fatQ += (item.q || 0);
            });
            (eData || []).forEach(item => {
                const c = (item.cl || 'Outros').trim();
                if (!classMap[c]) classMap[c] = { name: c, fatV: 0, fatQ: 0, extV: 0, extQ: 0, cancV: 0, cancQ: 0 };
                classMap[c].extV += (item.v || 0);
                classMap[c].extQ += (item.q || 0);
                classMap[c].cancV += (item.vc || 0);
                classMap[c].cancQ += (item.qc || 0);
            });
            const classSorted = Object.values(classMap).map(c => {
                const totalV = c.fatV + c.extV;
                const totalQ = c.fatQ + c.extQ;
                const grossV = totalV + (c.cancV || 0);
                const pctFat = grossV > 0 ? (c.fatV / grossV * 100) : 0;
                const pctExt = grossV > 0 ? (c.extV / grossV * 100) : 0;
                const pctCanc = grossV > 0 ? ((c.cancV || 0) / grossV * 100) : 0;
                return { ...c, totalV, totalQ, grossV, pctFat, pctExt, pctCanc };
            }).sort((a, b) => b.totalV - a.totalV).slice(0, limit);

            let html = '<div class="ranking-items-list" style="max-height: 480px; overflow-y: auto; padding-right: 4px;">';
            classSorted.forEach((item, idx) => {
                const pos = idx + 1;
                const posBadgeClass = pos === 1 ? 'pos-1' : (pos === 2 ? 'pos-2' : (pos === 3 ? 'pos-3' : 'pos-other'));
                html += `
                    <div class="ranking-row-item">
                        <div class="ranking-row-top">
                            <div class="ranking-item-left">
                                <span class="ranking-pos-badge ${posBadgeClass}">${pos}º</span>
                                <div class="ranking-item-info">
                                    <span class="ranking-item-name">${escapeHTML(item.name)}</span>
                                    <span class="ranking-item-sub">${item.totalQ.toLocaleString('pt-BR')} peças previstas</span>
                                </div>
                            </div>
                            <div class="ranking-item-right comp-rank-split-val">
                                <span class="val-tot">${formatBRL(item.totalV)}</span>
                                <div class="comp-rank-split-sub">
                                    <span class="val-fat" style="color: #34d399;">Fat: ${formatBRL(item.fatV)} (${(item.fatQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                    <span class="val-ext" style="color: #60a5fa;">Entr: ${formatBRL(item.extV)} (${(item.extQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                    ${item.cancV > 0 ? `<span class="val-canc" style="color: #f87171; font-weight: 600;"><i class='bx bx-x-circle'></i> Canc: ${formatBRL(item.cancV)} (${(item.cancQ || 0).toLocaleString('pt-BR')} pçs)</span>` : ''}
                                </div>
                            </div>
                        </div>
                        <div class="comp-progress-wrap" style="margin-top: 5px;">
                            <div class="comp-progress-bar">
                                <div class="comp-bar-fat" style="width: ${item.pctFat.toFixed(1)}%; background: #10b981;" title="Faturado: ${item.pctFat.toFixed(1)}%"></div>
                                <div class="comp-bar-ext" style="width: ${item.pctExt.toFixed(1)}%; background: #3b82f6;" title="A Entregar: ${item.pctExt.toFixed(1)}%"></div>
                                <div class="comp-bar-canc" style="width: ${item.pctCanc.toFixed(1)}%; background: #ef4444;" title="Cancelado: ${item.pctCanc.toFixed(1)}%"></div>
                            </div>
                            <div class="comp-progress-labels">
                                <span style="color: #34d399; font-size: 0.72rem; font-weight: 500; white-space: nowrap;">${item.pctFat.toFixed(0)}% Fat (${(item.fatQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                <span style="color: #60a5fa; font-size: 0.72rem; font-weight: 500; white-space: nowrap;">${item.pctExt.toFixed(0)}% Entr (${(item.extQ || 0).toLocaleString('pt-BR')} pçs)</span>
                                ${item.cancV > 0 ? `<span style="color: #f87171; font-size: 0.72rem; font-weight: 500; white-space: nowrap;">${item.pctCanc.toFixed(0)}% Canc (${(item.cancQ || 0).toLocaleString('pt-BR')} pçs)</span>` : ''}
                            </div>
                        </div>
                    </div>
                `;
            });
            html += '</div>';
            classContainer.innerHTML = html;
        }

        // 4. Maiores Notas Fiscais (somente faturamento realizado)
        if (ordersContainer) {
            const nfsFatMap = {};
            bData.forEach(item => {
                let num = getCleanNfNumber(item) || (item.nf || '').trim();
                if (/venda\s*programada/i.test(num) || !/\d/.test(num)) num = '';
                const key = num ? `NF_${num}` : `NF_NO_${item.d}_${item.c || Math.random()}`;
                if (!nfsFatMap[key]) {
                    const cMatch = resolveClientForItem(item, clientsMap);
                    nfsFatMap[key] = {
                        name: num ? `NF ${num}` : 'NF s/ número',
                        rawNf: num,
                        date: item.d || '-',
                        client: (cMatch && (cMatch['FANTASIA'] || cMatch['NOME FANTASIA'])) || item.f || item.z || 'Cliente',
                        v: 0,
                        q: 0
                    };
                }
                nfsFatMap[key].v += (item.v || 0);
                nfsFatMap[key].q += (item.q || 0);
            });

            const allOrders = Object.values(nfsFatMap)
                .sort((a, b) => (currentKpiDisplayMode === 'pieces') ? (b.q - a.q) : (b.v - a.v))
                .slice(0, limit);

            if (allOrders.length === 0) {
                ordersContainer.innerHTML = '<div style="text-align: center; padding: 2rem; color: var(--text-secondary); font-size: 0.85rem;">Nenhuma nota fiscal encontrada no período.</div>';
            } else {
                let html = '<div class="ranking-items-list" style="max-height: 480px; overflow-y: auto; padding-right: 4px;">';
                allOrders.forEach((item, idx) => {
                    const pos = idx + 1;
                    const posBadgeClass = pos === 1 ? 'pos-1' : (pos === 2 ? 'pos-2' : (pos === 3 ? 'pos-3' : 'pos-other'));
                    const pInfo = getPedidoInfoForNf(item.rawNf || item.name);
                    const pedBadge = (pInfo && pInfo.ped) 
                        ? `<span class="badge-ped-link" style="margin-left: 6px;"><i class='bx bx-purchase-tag'></i> Ped: ${escapeHTML(pInfo.ped)}${pInfo.pedExt ? ' (Ext: ' + escapeHTML(pInfo.pedExt) + ')' : ''}</span>`
                        : '';
                    html += `
                        <div class="ranking-row-item nf-clickable" onclick="openNfItemsModal('${escapeHTML(item.rawNf || item.name)}', '${escapeHTML(item.client)}', '${escapeHTML(item.date)}')" title="Clique para ver os produtos, fotos, quantidades e valores desta nota fiscal">
                            <div class="ranking-row-top">
                                <div class="ranking-item-left">
                                    <span class="ranking-pos-badge ${posBadgeClass}">${pos}º</span>
                                    <div class="ranking-item-info">
                                        <div style="display: flex; align-items: center; gap: 0.4rem;">
                                            <span class="ranking-item-name" style="color: #60a5fa; cursor: pointer;"><i class='bx bx-receipt' style="font-size:0.95em; vertical-align:middle; margin-right:2px;"></i>${escapeHTML(item.name)}</span>${pedBadge}
                                        </div>
                                        <span class="ranking-item-sub">${escapeHTML(item.date)} &bull; ${escapeHTML(item.client)}</span>
                                    </div>
                                </div>
                                <div class="ranking-item-right" style="text-align: right;">
                                    <span class="ranking-item-value" style="color: #34d399;">${formatBRL(item.v)}</span>
                                    <span class="ranking-item-sub font-mono">${item.q.toLocaleString('pt-BR')} pçs</span>
                                </div>
                            </div>
                        </div>
                    `;
                });
                html += '</div>';
                ordersContainer.innerHTML = html;
            }
        }
    }

    // ==========================================================================
    // 6. ANÁLISE DE RECORRÊNCIA: DIAS SEM FATURAR POR CLIENTE (CNPJ)
    // ==========================================================================

    let currentCompAgingList = [];
    let compAgingViewMode = 'rank'; // 'rank' (Top Lojas) ou 'dist' (Distribuição por faixas)
    let compAgingRankLimit = 15;
    let compAgingFilterStatus = 'all';
    let compAgingFilterDays = 'all';
    let compAgingFilterCarteira = 'all';
    let compAgingSearchQuery = '';
    let compAgingSortCol = 'days';
    let compAgingSortDir = 'desc';
    let chartCompAgingInstance = null;
    let agingCardExpanded = true;

    window.toggleAgingCardSection = function() {
        agingCardExpanded = !agingCardExpanded;
        const body = document.getElementById('aging-collapsible-body');
        const icon = document.getElementById('icon-toggle-aging-card');
        const label = document.getElementById('label-toggle-aging-card');
        if (body) body.style.display = agingCardExpanded ? 'block' : 'none';
        if (icon) icon.className = agingCardExpanded ? 'bx bx-chevron-up' : 'bx bx-chevron-down';
        if (label) label.textContent = agingCardExpanded ? 'Recolher' : 'Expandir';
    };

    window.setAgingChartView = function(mode) {
        compAgingViewMode = mode;
        const btnRank = document.getElementById('btn-aging-view-rank');
        const btnDist = document.getElementById('btn-aging-view-dist');
        if (btnRank) btnRank.classList.toggle('active', mode === 'rank');
        if (btnDist) btnDist.classList.toggle('active', mode === 'dist');
        applyAgingFiltersAndRender(false);
    };

    window.onAgingChartLimitChange = function(limit) {
        compAgingRankLimit = limit;
        applyAgingFiltersAndRender(false);
    };

    window.toggleAgingStatusFilter = function(status) {
        if (status === 'all') {
            compAgingFilterStatus = 'all';
        } else if (compAgingFilterStatus === status) {
            // Clicar na mesma pílula desmarca e volta a mostrar todos
            compAgingFilterStatus = 'all';
        } else {
            compAgingFilterStatus = status;
        }

        const selectEl = document.getElementById('aging-filter-status');
        if (selectEl) selectEl.value = compAgingFilterStatus;

        syncAgingStatusPills();
        applyAgingFiltersAndRender(false);
    };

    function syncAgingStatusPills() {
        const statuses = ['all', 'ATIVO', 'NAO_FIDELIZADO', 'INATIVO', 'SEM_CADASTRO'];
        statuses.forEach(st => {
            const btn = document.getElementById(`btn-pill-status-${st}`);
            if (btn) {
                btn.classList.toggle('active', compAgingFilterStatus === st);
            }
        });
    }

    window.onAgingFiltersChanged = function() {
        compAgingFilterStatus = document.getElementById('aging-filter-status')?.value || 'all';
        compAgingFilterDays = document.getElementById('aging-filter-days')?.value || 'all';
        compAgingFilterCarteira = document.getElementById('aging-filter-carteira')?.value || 'all';
        syncAgingStatusPills();
        applyAgingFiltersAndRender(false);
    };

    window.onAgingSearchInput = function(val) {
        compAgingSearchQuery = (val || '').trim().toLowerCase();
        applyAgingFiltersAndRender(false);
    };

    window.onAgingSortChange = function(val) {
        if (!val) return;
        const parts = val.split('_');
        const dir = parts.pop();
        const col = parts.join('_');
        compAgingSortCol = col;
        compAgingSortDir = dir || 'desc';
        updateAgingSortHeaders();
        applyAgingFiltersAndRender(false);
    };

    window.sortAgingTable = function(col) {
        if (compAgingSortCol === col) {
            compAgingSortDir = (compAgingSortDir === 'desc') ? 'asc' : 'desc';
        } else {
            compAgingSortCol = col;
            compAgingSortDir = ['fantasia', 'rede', 'status', 'cnpj'].includes(col) ? 'asc' : 'desc';
        }
        const sortSelect = document.getElementById('aging-sort-select');
        if (sortSelect) {
            const expectedVal = `${col}_${compAgingSortDir}`;
            if (Array.from(sortSelect.options).some(o => o.value === expectedVal)) {
                sortSelect.value = expectedVal;
            }
        }
        updateAgingSortHeaders();
        applyAgingFiltersAndRender(false);
    };

    function updateAgingSortHeaders() {
        document.querySelectorAll('#comp-table-aging th.sortable').forEach(th => {
            th.classList.remove('active-sort');
            const icon = th.querySelector('.th-sort-icon i');
            if (icon) icon.className = 'bx bx-sort';
        });
        const activeTh = document.getElementById(`th-aging-${compAgingSortCol}`);
        if (activeTh) {
            activeTh.classList.add('active-sort');
            const icon = activeTh.querySelector('.th-sort-icon i');
            if (icon) icon.className = (compAgingSortDir === 'asc') ? 'bx bx-sort-up' : 'bx bx-sort-down';
        }
    }

    function getBrandStatusBadgeHtml(status) {
        if (status === 'ATIVO') {
            return '<span class="client-status-badge status-ativo" style="background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3); font-weight: 600; padding: 2px 7px; border-radius: 6px; font-size: 0.72rem; display: inline-flex; align-items: center; gap: 4px;" title="Cliente Ativo no cadastro da marca"><i class=\'bx bx-check-circle\'></i> Ativo</span>';
        }
        if (status === 'NAO_FIDELIZADO') {
            return '<span class="client-status-badge status-nao-fid" style="background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.3); font-weight: 600; padding: 2px 7px; border-radius: 6px; font-size: 0.72rem; display: inline-flex; align-items: center; gap: 4px;" title="Cliente Não Fidelizado na marca"><i class=\'bx bx-time\'></i> Não Fidelizado</span>';
        }
        if (status === 'INATIVO') {
            return '<span class="client-status-badge status-inativo" style="background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3); font-weight: 600; padding: 2px 7px; border-radius: 6px; font-size: 0.72rem; display: inline-flex; align-items: center; gap: 4px;" title="Cliente Inativo na marca"><i class=\'bx bx-x-circle\'></i> Inativo</span>';
        }
        return '<span class="client-status-badge status-sem-cadastro" style="background: rgba(148, 163, 184, 0.12); color: #94a3b8; border: 1px solid rgba(148, 163, 184, 0.25); font-weight: 600; padding: 2px 7px; border-radius: 6px; font-size: 0.72rem; display: inline-flex; align-items: center; gap: 4px;" title="Sem cadastro na marca"><i class=\'bx bx-minus-circle\'></i> Sem Cadastro</span>';
    }

    function getDaysBadgeHtml(days) {
        if (days === null || days === undefined) {
            return '<span style="background: rgba(148, 163, 184, 0.15); color: #94a3b8; border: 1px solid rgba(148, 163, 184, 0.3); font-weight: 600; padding: 2px 8px; border-radius: 6px; font-size: 0.74rem; display: inline-flex; align-items: center; gap: 4px;"><i class=\'bx bx-help-circle\'></i> Sem emissão</span>';
        }
        if (days === 0) {
            return '<span style="background: rgba(16, 185, 129, 0.2); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.4); font-weight: 700; padding: 2px 8px; border-radius: 6px; font-size: 0.74rem; display: inline-flex; align-items: center; gap: 4px;"><i class=\'bx bx-check-double\'></i> Hoje</span>';
        }
        if (days <= 30) {
            return `<span style="background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3); font-weight: 700; padding: 2px 8px; border-radius: 6px; font-size: 0.74rem; display: inline-flex; align-items: center; gap: 4px;"><i class='bx bx-check'></i> ${days} dias</span>`;
        }
        if (days <= 60) {
            return `<span style="background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.3); font-weight: 700; padding: 2px 8px; border-radius: 6px; font-size: 0.74rem; display: inline-flex; align-items: center; gap: 4px;"><i class='bx bx-time'></i> ${days} dias</span>`;
        }
        if (days <= 90) {
            return `<span style="background: rgba(249, 115, 22, 0.15); color: #fb923c; border: 1px solid rgba(249, 115, 22, 0.3); font-weight: 700; padding: 2px 8px; border-radius: 6px; font-size: 0.74rem; display: inline-flex; align-items: center; gap: 4px;"><i class='bx bx-error'></i> ${days} dias</span>`;
        }
        return `<span style="background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3); font-weight: 700; padding: 2px 8px; border-radius: 6px; font-size: 0.74rem; display: inline-flex; align-items: center; gap: 4px;"><i class='bx bx-error-circle'></i> ${days} dias</span>`;
    }

    // Abertura garantida e infalível da ficha do cliente
    window.openAgingClientDetail = function(cleanCnpjOrKey, optFantasia, optRazao) {
        if (!cleanCnpjOrKey && !optFantasia && !optRazao) return;
        const clean = cleanDigits(cleanCnpjOrKey);
        const clean14 = clean ? clean.padStart(14, '0') : '';

        let list = window.clientsMasterData || [];
        if (!list || list.length === 0) {
            if (typeof window.initClientsModule === 'function') {
                window.initClientsModule();
                list = window.clientsMasterData || [];
            }
        }
        if ((!list || list.length === 0) && window.INITIAL_CLIENTS_DATA) {
            list = window.INITIAL_CLIENTS_DATA;
        }

        let client = null;
        if (clean) {
            client = list.find(c => {
                const cCnpj = cleanDigits(c['CNPJ']);
                return cCnpj === clean || (cCnpj && cCnpj.padStart(14, '0') === clean14);
            });
        }

        if (!client) {
            const rawKey = typeof cleanCnpjOrKey === 'string' ? cleanCnpjOrKey.replace(/^(FANT_|RAZ_|CLI_)/i, '').trim().toLowerCase() : '';
            const fTarget = (optFantasia || '').trim().toLowerCase();
            const rTarget = (optRazao || '').trim().toLowerCase();

            client = list.find(c => {
                const cFant = (c['FANTASIA'] || c['NOME FANTASIA'] || '').trim().toLowerCase();
                const cRaz = (c['RAZAO SOCIAL'] || c['RAZÃO SOCIAL'] || '').trim().toLowerCase();
                const cCli = (c['CLIFOR'] || c['CODIGO'] || '').toString().trim().toLowerCase();

                if (rawKey && (cFant === rawKey || cRaz === rawKey || cCli === rawKey)) return true;
                if (fTarget && cFant && (cFant === fTarget || cFant.includes(fTarget) || fTarget.includes(cFant))) return true;
                if (rTarget && cRaz && (cRaz === rTarget || cRaz.includes(rTarget) || rTarget.includes(cRaz))) return true;
                return false;
            });
        }

        if (client && typeof window.openClientDetailModal === 'function') {
            window.openClientDetailModal(client);
        } else if (clean && typeof window.openClientDetailByCnpj === 'function' && window.openClientDetailByCnpj !== window.openAgingClientDetail) {
            window.openClientDetailByCnpj(clean);
        } else {
            if (typeof window.showNotification === 'function') {
                window.showNotification('Ficha cadastral não encontrada para ' + (cleanCnpjOrKey || optFantasia || optRazao || '') + '.', 'info');
            }
        }
    };

    function renderComparisonAgingSection(bData, eData, clientsMap) {
        if (!clientsMap) clientsMap = buildClientsMap();
        if (!bData) bData = lastCompFilteredBilling || [];
        if (!eData) eData = lastCompFilteredExtrato || [];

        // 1. Mapear todas as NFs históricas do faturamento bruto para identificar a data máxima por CNPJ, CLI e Fantasia
        const rawBilling = getBillingData();
        const histLatestBillingMap = new Map();
        rawBilling.forEach(it => {
            const cleanC = cleanDigits(it.c);
            const cli = (it.cli || '').toString().trim();
            const fant = (it.f || '').toString().trim().toUpperCase();
            const raz = (it.z || '').toString().trim().toUpperCase();
            const dObj = parseDateBR(it.d);
            if (!dObj) return;
            const cleanNf = getCleanNfNumber(it);
            const validNf = isCleanValidNf(cleanNf) ? cleanNf : (isCleanValidNf(it.nf) ? it.nf.trim() : '');

            const recordHist = (k) => {
                if (!k) return;
                const existing = histLatestBillingMap.get(k);
                if (!existing) {
                    histLatestBillingMap.set(k, {
                        dObj: dObj,
                        dStr: it.d,
                        nf: validNf || '-',
                        val: it.v || 0
                    });
                } else {
                    if (dObj > existing.dObj) {
                        existing.dObj = dObj;
                        existing.dStr = it.d;
                        if (validNf) existing.nf = validNf;
                        existing.val = it.v || 0;
                    } else if (dObj.getTime() === existing.dObj.getTime()) {
                        if (validNf && (!existing.nf || existing.nf === '-' || !isCleanValidNf(existing.nf))) {
                            existing.nf = validNf;
                        }
                    }
                }
            };

            if (cleanC) recordHist(cleanC);
            if (cli) recordHist('CLI_' + cli);
            if (fant) recordHist('FANT_' + fant);
            if (raz) recordHist('RAZ_' + raz);
        });
        // 2. Determinar a marca ativa para checagem de status
        const selectedBrands = (typeof getIndCMSSelectedValues === 'function') ? getIndCMSSelectedValues('brand') : [];
        const activeBrandForStatus = (selectedBrands && selectedBrands.length === 1) ? selectedBrands[0] : 'NEW ERA';

        // 3. Compilar lojas presentes no confronto (Faturamento filtrado + Saldo a Entregar filtrado)
        const agingMap = new Map();

        const processAgingItem = (item, isBilling) => {
            const clientMatch = resolveClientForItem(item, clientsMap);
            const rawCnpj = item.c || (clientMatch && clientMatch['CNPJ']) || '';
            const cleanC = cleanDigits(rawCnpj);
            const key = cleanC || (item.cli ? `CLI_${item.cli}` : (item.f || 'DESCONHECIDO'));

            if (!agingMap.has(key)) {
                const fant = (clientMatch && (clientMatch['FANTASIA'] || clientMatch['NOME FANTASIA'])) || item.f || '';
                const raz = (clientMatch && (clientMatch['RAZAO SOCIAL'] || clientMatch['RAZÃO SOCIAL'])) || item.z || '';
                const rede = (clientMatch && clientMatch['GRUPO']) || item.r || item.g || '';
                const cidade = (clientMatch && (clientMatch['CIDADE'] || clientMatch['MUNICÍPIO'])) || item.cid || '';

                let brandStatus = 'SEM_CADASTRO';
                if (clientMatch && typeof window.getClientBrandStatus === 'function') {
                    brandStatus = window.getClientBrandStatus(clientMatch, activeBrandForStatus);
                } else if (clientMatch) {
                    brandStatus = clientMatch[activeBrandForStatus + '_STATUS'] || clientMatch[activeBrandForStatus] || 'SEM_CADASTRO';
                }

                const histInfo = (cleanC ? histLatestBillingMap.get(cleanC) : null) || (item.cli ? histLatestBillingMap.get('CLI_' + item.cli) : null) || (fant ? histLatestBillingMap.get('FANT_' + fant.toUpperCase()) : null) || (raz ? histLatestBillingMap.get('RAZ_' + raz.toUpperCase()) : null);
                const latestDateObj = histInfo ? histInfo.dObj : null;
                const latestDateStr = histInfo ? histInfo.dStr : null;
                const latestNf = histInfo ? histInfo.nf : '-';

                agingMap.set(key, {
                    key,
                    cnpjClean: cleanC,
                    cnpjFormatted: cleanC ? formatCNPJMask(cleanC.padStart(14, '0')) : (item.cli ? `Cód ${item.cli}` : '-'),
                    fantasia: fant,
                    razao: raz,
                    rede: rede,
                    cidade: cidade,
                    brandStatus: brandStatus,
                    latestDateObj: latestDateObj,
                    latestDateStr: latestDateStr,
                    latestNf: latestNf,
                    daysWithoutBilling: null,
                    daysRangeKey: 'no_billing',
                    fatV: 0,
                    fatQ: 0,
                    extV: 0,
                    extQ: 0,
                    clientMaster: clientMatch
                });
            }

            const rec = agingMap.get(key);
            if (isBilling) {
                rec.fatV += (item.v || 0);
                rec.fatQ += (item.q || 0);
                const dObj = parseDateBR(item.d);
                if (dObj && (!rec.latestDateObj || dObj > rec.latestDateObj)) {
                    rec.latestDateObj = dObj;
                    rec.latestDateStr = item.d;
                    const candNf = getCleanNfNumber(item);
                    if (isCleanValidNf(candNf)) {
                        rec.latestNf = candNf;
                    }
                }
            } else {
                rec.extV += (item.v || 0);
                rec.extQ += (item.q || 0);
            }
        };

        bData.forEach(it => processAgingItem(it, true));
        eData.forEach(it => processAgingItem(it, false));

        // 4. Calcular os dias sem faturamento decorridos até a data de hoje
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

        let totalDaysSum = 0;
        let storesWithDaysCount = 0;
        let activeDormantCount = 0;
        let countAtivo = 0, countNaoFid = 0, countInativo = 0, countSemCad = 0;
        let carteiraTotalVal = 0, carteiraStoresCount = 0, nonActiveCount = 0;

        currentCompAgingList = Array.from(agingMap.values()).map(rec => {
            if (!isCleanValidNf(rec.latestNf)) {
                const hNf = rec.cnpjClean ? histLatestBillingMap.get(rec.cnpjClean) : null;
                if (hNf && isCleanValidNf(hNf.nf)) rec.latestNf = hNf.nf;
                else rec.latestNf = '-';
            }
            if (rec.latestDateObj) {
                const t1 = new Date(rec.latestDateObj.getFullYear(), rec.latestDateObj.getMonth(), rec.latestDateObj.getDate());
                const diff = Math.max(0, Math.floor((today.getTime() - t1.getTime()) / (1000 * 60 * 60 * 24)));
                rec.daysWithoutBilling = diff;
                totalDaysSum += diff;
                storesWithDaysCount++;
                if (diff <= 30) rec.daysRangeKey = '0_30';
                else if (diff <= 60) rec.daysRangeKey = '31_60';
                else if (diff <= 90) rec.daysRangeKey = '61_90';
                else rec.daysRangeKey = '90_plus';
            } else {
                rec.daysWithoutBilling = null;
                rec.daysRangeKey = 'no_billing';
            }

            if (rec.brandStatus === 'ATIVO') {
                countAtivo++;
                if (rec.daysWithoutBilling === null || rec.daysWithoutBilling > 60) {
                    activeDormantCount++;
                }
            } else if (rec.brandStatus === 'NAO_FIDELIZADO') {
                countNaoFid++;
                nonActiveCount++;
            } else if (rec.brandStatus === 'INATIVO') {
                countInativo++;
                nonActiveCount++;
            } else {
                countSemCad++;
                nonActiveCount++;
            }

            if (rec.extV > 0 || rec.extQ > 0) {
                carteiraTotalVal += rec.extV;
                carteiraStoresCount++;
            }

            return rec;
        });

        // 5. Atualizar mini KPIs e legendas
        const avgDays = storesWithDaysCount > 0 ? Math.round(totalDaysSum / storesWithDaysCount) : 0;
        const elAvgDays = document.getElementById('aging-kpi-avg-days');
        const elDormant = document.getElementById('aging-kpi-active-dormant');
        const elCarteiraVal = document.getElementById('aging-kpi-carteira-val');
        const elCarteiraStores = document.getElementById('aging-kpi-carteira-stores');
        const elNonActive = document.getElementById('aging-kpi-non-active-count');
        const elTotalBadge = document.getElementById('aging-total-badge');
        const elCritBadge = document.getElementById('aging-critical-badge');

        if (elAvgDays) elAvgDays.textContent = `${avgDays} dias`;
        if (elDormant) elDormant.textContent = `${activeDormantCount} ${activeDormantCount === 1 ? 'loja' : 'lojas'}`;
        if (elCarteiraVal) elCarteiraVal.textContent = formatBRL(carteiraTotalVal);
        if (elCarteiraStores) elCarteiraStores.textContent = `${carteiraStoresCount} ${carteiraStoresCount === 1 ? 'loja com pedidos' : 'lojas com pedidos'}`;
        if (elNonActive) elNonActive.textContent = `${nonActiveCount} ${nonActiveCount === 1 ? 'loja' : 'lojas'}`;
        if (elTotalBadge) elTotalBadge.textContent = `${currentCompAgingList.length} ${currentCompAgingList.length === 1 ? 'Cliente Analisado' : 'Clientes Analisados'}`;
        
        if (elCritBadge) {
            if (activeDormantCount > 0) {
                elCritBadge.style.display = 'inline-block';
                elCritBadge.textContent = `${activeDormantCount} Críticos (+60d)`;
            } else {
                elCritBadge.style.display = 'none';
            }
        }

        const legTot = document.getElementById('aging-legend-total');
        const legAtivo = document.getElementById('aging-legend-active');
        const legNaoFid = document.getElementById('aging-legend-nao-fid');
        const legInat = document.getElementById('aging-legend-inativo');
        const legSemCad = document.getElementById('aging-legend-sem-cad');
        if (legTot) legTot.textContent = currentCompAgingList.length;
        if (legAtivo) legAtivo.textContent = countAtivo;
        if (legNaoFid) legNaoFid.textContent = countNaoFid;
        if (legInat) legInat.textContent = countInativo;
        if (legSemCad) legSemCad.textContent = countSemCad;

        syncAgingStatusPills();
        applyAgingFiltersAndRender(false);
    }

    function applyAgingFiltersAndRender(resetFilters = false) {
        if (resetFilters) {
            compAgingFilterStatus = 'all';
            compAgingFilterDays = 'all';
            compAgingFilterCarteira = 'all';
            compAgingSearchQuery = '';
            const sSt = document.getElementById('aging-filter-status');
            const sDy = document.getElementById('aging-filter-days');
            const sCt = document.getElementById('aging-filter-carteira');
            const sSr = document.getElementById('aging-search-input');
            if (sSt) sSt.value = 'all';
            if (sDy) sDy.value = 'all';
            if (sCt) sCt.value = 'all';
            if (sSr) sSr.value = '';
        }

        let filtered = currentCompAgingList.filter(row => {
            // Filtro de status na marca
            if (compAgingFilterStatus !== 'all' && row.brandStatus !== compAgingFilterStatus) return false;

            // Filtro de faixa de dias
            if (compAgingFilterDays !== 'all' && row.daysRangeKey !== compAgingFilterDays) return false;

            // Filtro de carteira
            if (compAgingFilterCarteira === 'with_orders' && (row.extV <= 0 && row.extQ <= 0)) return false;
            if (compAgingFilterCarteira === 'without_orders' && (row.extV > 0 || row.extQ > 0)) return false;

            // Busca por texto
            if (compAgingSearchQuery) {
                const q = compAgingSearchQuery;
                const matchCnpj = (row.cnpjClean && row.cnpjClean.includes(q)) || (row.cnpjFormatted && row.cnpjFormatted.toLowerCase().includes(q));
                const matchFant = row.fantasia && row.fantasia.toLowerCase().includes(q);
                const matchRaz = row.razao && row.razao.toLowerCase().includes(q);
                const matchRede = row.rede && row.rede.toLowerCase().includes(q);
                if (!matchCnpj && !matchFant && !matchRaz && !matchRede) return false;
            }

            return true;
        });

        // Ordenão
        filtered.sort((a, b) => {
            let res = 0;
            if (compAgingSortCol === 'days') {
                const daysA = (a.daysWithoutBilling === null) ? -1 : a.daysWithoutBilling;
                const daysB = (b.daysWithoutBilling === null) ? -1 : b.daysWithoutBilling;
                res = daysA - daysB;
            } else if (compAgingSortCol === 'extV') {
                res = (a.extV || 0) - (b.extV || 0);
            } else if (compAgingSortCol === 'extQ') {
                res = (a.extQ || 0) - (b.extQ || 0);
            } else if (compAgingSortCol === 'fatV') {
                res = (a.fatV || 0) - (b.fatV || 0);
            } else if (compAgingSortCol === 'fantasia' || compAgingSortCol === 'name') {
                res = (a.fantasia || '').localeCompare(b.fantasia || '', 'pt-BR');
            } else if (compAgingSortCol === 'rede') {
                res = (a.rede || '').localeCompare(b.rede || '', 'pt-BR');
            } else if (compAgingSortCol === 'status') {
                const order = { 'ATIVO': 1, 'NAO_FIDELIZADO': 2, 'INATIVO': 3, 'SEM_CADASTRO': 4 };
                res = (order[a.brandStatus] || 5) - (order[b.brandStatus] || 5);
            } else if (compAgingSortCol === 'cnpj') {
                res = (a.cnpjClean || '').localeCompare(b.cnpjClean || '');
            } else if (compAgingSortCol === 'lastDate') {
                const tA = a.latestDateObj ? a.latestDateObj.getTime() : 0;
                const tB = b.latestDateObj ? b.latestDateObj.getTime() : 0;
                res = tA - tB;
            } else if (compAgingSortCol === 'lastNf') {
                res = (a.latestNf || '').localeCompare(b.latestNf || '');
            }
            return (compAgingSortDir === 'desc') ? -res : res;
        });

        renderAgingChart(filtered);
        renderAgingTable(filtered);
    }

    function renderAgingChart(filteredList) {
        if (!window.Chart) return;
        const canvas = document.getElementById('chart-comp-aging');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        if (chartCompAgingInstance) {
            chartCompAgingInstance.destroy();
            chartCompAgingInstance = null;
        }

        const limitControls = document.getElementById('aging-chart-limit-controls');
        const chartContainer = document.getElementById('aging-chart-container');

        if (compAgingViewMode === 'rank') {
            if (limitControls) limitControls.style.display = 'flex';

            const validList = filteredList.filter(row => row.daysWithoutBilling !== null);
            validList.sort((a, b) => (b.daysWithoutBilling || 0) - (a.daysWithoutBilling || 0));

            let limit = validList.length;
            if (compAgingRankLimit !== 'all') {
                limit = parseInt(compAgingRankLimit, 10) || 15;
            }
            const items = validList.slice(0, limit);

            if (chartContainer) {
                const dynamicHeight = Math.max(140, items.length * 28 + 60);
                chartContainer.style.height = `${dynamicHeight}px`;
            }

            const labels = items.map(it => {
                const name = it.fantasia || it.razao || it.cnpjFormatted;
                return name.length > 25 ? name.substring(0, 23) + '...' : name;
            });
            const dataVals = items.map(it => it.daysWithoutBilling || 0);

            const bgColors = items.map(it => {
                if (it.brandStatus === 'ATIVO') return 'rgba(16, 185, 129, 0.85)';
                if (it.brandStatus === 'NAO_FIDELIZADO') return 'rgba(245, 158, 11, 0.85)';
                if (it.brandStatus === 'INATIVO') return 'rgba(239, 68, 68, 0.85)';
                return 'rgba(148, 163, 184, 0.85)';
            });

            const borderColors = items.map(it => {
                if (it.brandStatus === 'ATIVO') return '#10b981';
                if (it.brandStatus === 'NAO_FIDELIZADO') return '#f59e0b';
                if (it.brandStatus === 'INATIVO') return '#ef4444';
                return '#94a3b8';
            });

            chartCompAgingInstance = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels,
                    datasets: [{
                        label: 'Dias sem Faturar',
                        maxBarThickness: 24,
                        barPercentage: 0.8,
                        categoryPercentage: 0.9,
                        data: dataVals,
                        backgroundColor: bgColors,
                        borderColor: borderColors,
                        borderWidth: 1.5,
                        borderRadius: 4
                    }]
                },
                options: {
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    resizeDelay: 100,
                    onClick: function(evt, elements) {
                        if (!elements || elements.length === 0) return;
                        const idx = elements[0].index;
                        const it = items[idx];
                        if (it) {
                            window.openAgingClientDetail(it.cnpjClean || it.key);
                        }
                    },
                    onHover: function(evt, elements) {
                        const targetCanvas = evt.native ? evt.native.target : (evt.chart && evt.chart.canvas);
                        if (targetCanvas) {
                            targetCanvas.style.cursor = (elements && elements.length > 0) ? 'pointer' : 'default';
                        }
                    },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            callbacks: {
                                title: function(context) {
                                    const it = items[context[0].dataIndex];
                                    return (it.fantasia || it.razao) + (it.cnpjFormatted ? ` (${it.cnpjFormatted})` : '') + ' • [Clique p/ ver Ficha]';
                                },
                                label: function(context) {
                                    const it = items[context.dataIndex];
                                    const stMap = { 'ATIVO': 'Ativo', 'NAO_FIDELIZADO': 'Não Fidelizado', 'INATIVO': 'INATIVO', 'SEM_CADASTRO': 'Sem Cadastro' };
                                    const lines = [
                                        `Status na Marca: ${stMap[it.brandStatus] || it.brandStatus}`,
                                        `Dias sem Faturar: ${it.daysWithoutBilling} dias`,
                                        `Última NF: ${it.latestNf} em ${it.latestDateStr || '-'}`,
                                        `Faturamento Realizado: ${formatBRL(it.fatV)} (${it.fatQ} pçs)`
                                    ];
                                    if (it.extV > 0 || it.extQ > 0) {
                                        lines.push(`Saldo a Entregar: ${formatBRL(it.extV)} (${it.extQ} pçs em carteira)`);
                                    }
                                    return lines;
                                }
                            }
                        }
                    },
                    scales: {
                        x: {
                            title: {
                                display: true,
                                text: 'Quantidade de Dias sem Faturamento',
                                color: '#94a3b8',
                                font: { size: 11, weight: '600' }
                            },
                            grid: { color: 'rgba(255, 255, 255, 0.05)' },
                            ticks: { color: '#94a3b8', font: { size: 11 } }
                        },
                        y: {
                            grid: { display: false },
                            ticks: {
                                color: '#f8fafc',
                                font: { size: 11, weight: '600' },
                                autoSkip: false
                            }
                        }
                    }
                }
            });
        } else {
            if (limitControls) limitControls.style.display = 'none';
            if (chartContainer) chartContainer.style.height = '360px';

            const buckets = {
                '0_30': { label: '≤ 30 dias (Recente)', count: 0, extV: 0, extQ: 0, color: 'rgba(16, 185, 129, 0.85)', border: '#10b981' },
                '31_60': { label: '31 a 60 dias (Atenção)', count: 0, extV: 0, extQ: 0, color: 'rgba(245, 158, 11, 0.85)', border: '#f59e0b' },
                '61_90': { label: '61 a 90 dias (Alerta)', count: 0, extV: 0, extQ: 0, color: 'rgba(249, 115, 22, 0.85)', border: '#fb923c' },
                '90_plus': { label: '> 90 dias (Crítico)', count: 0, extV: 0, extQ: 0, color: 'rgba(239, 68, 68, 0.85)', border: '#ef4444' },
                'no_billing': { label: 'Sem Emissão Registrada', count: 0, extV: 0, extQ: 0, color: 'rgba(148, 163, 184, 0.85)', border: '#94a3b8' }
            };

            filteredList.forEach(row => {
                const b = buckets[row.daysRangeKey] || buckets['no_billing'];
                b.count++;
                b.extV += (row.extV || 0);
                b.extQ += (row.extQ || 0);
            });

            const keys = ['0_30', '31_60', '61_90', '90_plus', 'no_billing'];
            const labels = keys.map(k => buckets[k].label);
            const dataVals = keys.map(k => buckets[k].count);
            const bgColors = keys.map(k => buckets[k].color);
            const borderColors = keys.map(k => buckets[k].border);

            const totalStores = filteredList.length;

            chartCompAgingInstance = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels,
                    datasets: [{
                        label: 'Número de Lojas',
                        data: dataVals,
                        backgroundColor: bgColors,
                        borderColor: borderColors,
                        borderWidth: 1.5,
                        borderRadius: 6
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    resizeDelay: 100,
                    onClick: function(evt, elements) {
                        if (!elements || elements.length === 0) return;
                        const idx = elements[0].index;
                        const clickedKey = keys[idx];
                        if (clickedKey) {
                            const sDy = document.getElementById('aging-filter-days');
                            if (sDy) sDy.value = clickedKey;
                            compAgingFilterDays = clickedKey;
                            applyAgingFiltersAndRender(false);
                        }
                    },
                    onHover: function(evt, elements) {
                        const targetCanvas = evt.native ? evt.native.target : (evt.chart && evt.chart.canvas);
                        if (targetCanvas) {
                            targetCanvas.style.cursor = (elements && elements.length > 0) ? 'pointer' : 'default';
                        }
                    },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            callbacks: {
                                label: function(context) {
                                    const k = keys[context.dataIndex];
                                    const b = buckets[k];
                                    const pct = totalStores > 0 ? (b.count / totalStores * 100).toFixed(1) : 0;
                                    const lines = [
                                        `Lojas nesta faixa: ${b.count} (${pct}%) • [Clique p/ filtrar]`
                                    ];
                                    if (b.extV > 0) {
                                        lines.push(`Saldo a Entregar nesta faixa: ${formatBRL(b.extV)} (${b.extQ.toLocaleString('pt-BR')} pçs)`);
                                    }
                                    return lines;
                                }
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { display: false },
                            ticks: { color: '#f8fafc', font: { size: 11, weight: '600' } }
                        },
                        y: {
                            title: {
                                display: true,
                                text: 'Quantidade de Lojas',
                                color: '#94a3b8',
                                font: { size: 11, weight: '600' }
                            },
                            grid: { color: 'rgba(255, 255, 255, 0.05)' },
                            ticks: { color: '#94a3b8', font: { size: 11 } },
                            beginAtZero: true
                        }
                    }
                }
            });
        }
        refreshOpenChartTextView('chart-comp-aging');
    }

    function renderAgingTable(filteredList) {
        const tbody = document.getElementById('aging-tbody');
        const tfoot = document.getElementById('aging-tfoot');
        if (!tbody) return;

        if (!filteredList || filteredList.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="11" style="text-align: center; padding: 2.5rem 1rem; color: var(--text-secondary);">
                        <i class='bx bx-search-alt' style="font-size: 2rem; color: rgba(255,255,255,0.2); display: block; margin-bottom: 0.5rem;"></i>
                        Nenhuma loja encontrada com os filtros selecionados.
                    </td>
                </tr>
            `;
            if (tfoot) tfoot.innerHTML = '';
            return;
        }

        let sumFatV = 0, sumFatQ = 0, sumExtV = 0, sumExtQ = 0;
        let sumDays = 0, countWithDays = 0;

        let html = '';
        filteredList.forEach(row => {
            sumFatV += (row.fatV || 0);
            sumFatQ += (row.fatQ || 0);
            sumExtV += (row.extV || 0);
            sumExtQ += (row.extQ || 0);
            if (row.daysWithoutBilling !== null) {
                sumDays += row.daysWithoutBilling;
                countWithDays++;
            }

            const clientTitle = row.fantasia || row.razao || 'Loja sem nome';
            const clientSub = (row.razao && row.fantasia && row.razao.toUpperCase() !== row.fantasia.toUpperCase()) ? row.razao : '';

            html += `
                <tr class="comp-row" style="cursor: default;">
                    <td class="font-mono text-accent" style="font-weight: 600; font-size: 0.78rem; white-space: nowrap;">
                        ${escapeHTML(row.cnpjFormatted)}
                    </td>
                    <td>
                        <div style="font-weight: 600; color: var(--text-primary); font-size: 0.8rem;">
                            ${escapeHTML(clientTitle)}
                        </div>
                        ${clientSub ? `<div style="font-size: 0.70rem; color: var(--text-secondary);">${escapeHTML(clientSub)}</div>` : ''}
                    </td>
                    <td style="font-size: 0.76rem;">
                        <div style="font-weight: 500; color: #cbd5e1;">${escapeHTML(row.rede || '-')}</div>
                        ${row.cidade ? `<div style="font-size: 0.70rem; color: var(--text-secondary);">${escapeHTML(row.cidade)}</div>` : ''}
                    </td>
                    <td style="text-align: center;">
                        ${getBrandStatusBadgeHtml(row.brandStatus)}
                    </td>
                    <td style="text-align: center; font-size: 0.76rem;" class="font-mono">
                        ${isCleanValidNf(row.latestNf) ? `
                            <span class="nf-cell-link" onclick="openNfItemsModal('${escapeHTML(row.latestNf)}', '${escapeHTML(row.fantasia || row.razao || '')}', '${escapeHTML(row.latestDateStr || '')}')" title="Clique para ver os produtos da NF ${escapeHTML(row.latestNf)}">
                                <i class='bx bx-receipt'></i> ${escapeHTML(row.latestNf)}
                            </span>
                            ${(() => {
                                const pInfo = getPedidoInfoForNf(row.latestNf);
                                if (!pInfo || !pInfo.ped) return '';
                                const extText = pInfo.pedExt ? (' (Ext: ' + pInfo.pedExt + ')') : '';
                                return `<div style="font-size:0.68rem; color:#818cf8; margin-top:2px;" title="Pedido: ${escapeHTML(pInfo.ped)}${escapeHTML(extText)}">Ped: ${escapeHTML(pInfo.ped)}</div>`;
                            })()}
                            <span style="display:none;">
                            </span>
                        ` : '<span style="color: var(--text-secondary);">-</span>'}
                    </td>
                    <td style="text-align: center; font-size: 0.76rem;" class="font-mono">
                        ${escapeHTML(row.latestDateStr || '-')}
                    </td>
                    <td style="text-align: center;">
                        ${getDaysBadgeHtml(row.daysWithoutBilling)}
                    </td>
                    <td style="text-align: right; font-weight: 600; color: #34d399; font-size: 0.78rem;" class="font-mono">
                        ${formatBRL(row.fatV)}
                    </td>
                    <td style="text-align: right; font-weight: 600; color: #60a5fa; font-size: 0.78rem;" class="font-mono">
                        ${row.extV > 0 ? formatBRL(row.extV) : '<span style="color: var(--text-secondary);">-</span>'}
                    </td>
                    <td style="text-align: right; font-size: 0.78rem; color: #94a3b8;" class="font-mono">
                        ${row.extQ > 0 ? row.extQ.toLocaleString('pt-BR') : '-'}
                    </td>
                    <td style="text-align: center;">
                        <button type="button" class="btn-comp-detail btn-icon-only" onclick="window.openAgingClientDetail('${row.cnpjClean || row.key}', '${escapeHTML(row.fantasia || '')}', '${escapeHTML(row.razao || '')}')" title="Ver ficha cadastral completa da loja">
                            <i class='bx bx-id-card'></i>
                        </button>
                    </td>
                </tr>
            `;
        });
        tbody.innerHTML = html;

        // Rodapé com Totais Consolidados da Tabela
        if (tfoot) {
            const avgD = countWithDays > 0 ? Math.round(sumDays / countWithDays) : 0;
            tfoot.innerHTML = `
                <tr class="comp-row comp-master-summary-row" style="background: rgba(59, 130, 246, 0.12); border-top: 2px solid rgba(59, 130, 246, 0.35);">
                    <td class="font-mono" style="font-weight: 800; font-size: 0.80rem; white-space: nowrap; color: #fbbf24;">
                        <i class='bx bx-calculator' style="color: #fbbf24; margin-right: 4px;"></i> TOTAL
                    </td>
                    <td>
                        <div style="font-weight: 700; color: #fbbf24; font-size: 0.78rem;">${filteredList.length} ${filteredList.length === 1 ? 'Loja Filtrada' : 'Lojas Filtradas'}</div>
                        <div style="font-size: 0.70rem; color: var(--text-secondary);">Consolidado da seleção</div>
                    </td>
                    <td style="font-size: 0.76rem; font-weight: 600;">
                        <span class="badge" style="background: rgba(251, 191, 36, 0.15); color: #fbbf24; padding: 2px 7px; border-radius: 4px;">RESUMO</span>
                    </td>
                    <td style="text-align: center; font-size: 0.74rem; color: var(--text-secondary);">
                        ${countWithDays} c/ emissão
                    </td>
                    <td style="text-align: center; color: var(--text-secondary); font-size: 0.74rem;">-</td>
                    <td style="text-align: center; color: var(--text-secondary); font-size: 0.74rem;">Média:</td>
                    <td style="text-align: center;">
                        <span style="background: rgba(245, 158, 11, 0.2); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4); font-weight: 800; padding: 2px 8px; border-radius: 6px; font-size: 0.75rem;">${avgD} dias (méd.)</span>
                    </td>
                    <td style="text-align: right; font-weight: 700; color: #34d399; font-size: 0.78rem;" class="font-mono">${formatBRL(sumFatV)}</td>
                    <td style="text-align: right; font-weight: 700; color: #60a5fa; font-size: 0.78rem;" class="font-mono">${sumExtV > 0 ? formatBRL(sumExtV) : '-'}</td>
                    <td style="text-align: right; font-size: 0.78rem; font-weight: 700; color: #cbd5e1;" class="font-mono">${sumExtQ > 0 ? sumExtQ.toLocaleString('pt-BR') : '-'}</td>
                    <td style="text-align: center; color: var(--text-secondary);">-</td>
                </tr>
            `;
        }
    }

    window.exportAgingToExcel = function() {
        if (!window.XLSX) {
            window.showNotification('Biblioteca Excel indisponível.', 'error');
            return;
        }

        try {
            const wb = XLSX.utils.book_new();

            const stMap = { 'ATIVO': 'Ativo', 'NAO_FIDELIZADO': 'Não Fidelizado', 'INATIVO': 'INATIVO', 'SEM_CADASTRO': 'Sem Cadastro' };
            const rangeMap = {
                '0_30': 'Até 30 dias (Recente)',
                '31_60': '31 a 60 dias (Atenção)',
                '61_90': '61 a 90 dias (Alerta)',
                '90_plus': 'Mais de 90 dias (Crítico)',
                'no_billing': 'Sem faturamento registrado'
            };

            const exportRows = currentCompAgingList.map(c => ({
                'CNPJ': c.cnpjFormatted,
                'Nome Fantasia': c.fantasia,
                'Razão Social': c.razao,
                'Cidade': c.cidade || '',
                'Rede / Grupo': c.rede || '',
                'Status na Marca': stMap[c.brandStatus] || c.brandStatus,
                'Última NF': c.latestNf,
                'Data da Última NF': c.latestDateStr || 'Sem emissão',
                'Dias sem Faturar': c.daysWithoutBilling !== null ? c.daysWithoutBilling : 'Sem emissão',
                'Faixa de Inatividade': rangeMap[c.daysRangeKey] || c.daysRangeKey,
                'Faturamento no Período (R$)': c.fatV,
                'Peças Faturadas': c.fatQ,
                'A Entregar / Carteira (R$)': c.extV,
                'Peças A Entregar': c.extQ
            }));

            const ws = XLSX.utils.json_to_sheet(exportRows);
            XLSX.utils.book_append_sheet(wb, ws, 'Dias sem Faturar');

            const now = new Date();
            const dateSuffix = `${now.getFullYear()}${(now.getMonth()+1).toString().padStart(2,'0')}${now.getDate().toString().padStart(2,'0')}`;
            XLSX.writeFile(wb, `NEW_ERA_DIAS_SEM_FATURAR_CLIENTES_${dateSuffix}.xlsx`);
            window.showNotification('Relatório de Dias sem Faturar exportado com sucesso!', 'success');
        } catch (err) {
            console.error('Erro ao exportar dias sem faturar para Excel:', err);
            window.showNotification('Erro ao exportar: ' + err.message, 'error');
        }
    };

    // Auto-inicialização imediata caso a página tenha carregado ou sido recarregada na aba Indicadores
    try {
        const isIndActive = (sessionStorage.getItem('last_active_tab') === 'indicators') || 
                            document.getElementById('view-indicators')?.classList.contains('active');
        if (isIndActive) {
            window.renderIndicatorsView();
        }
    } catch (e) {
        console.warn('Auto-init Indicadores:', e);
    }
})();
