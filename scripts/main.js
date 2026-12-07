// --- 1. Inicialização do Firebase Principal (Controle de Estoque) ---
const firebaseConfig = {
    apiKey: "AIzaSyCUvbA1o5k-2QmXNZ8GcCWSzpLyMe7EYvg",
    authDomain: "controle-de-estoque-app-8382c.firebaseapp.com",
    projectId: "controle-de-estoque-app-8382c",
    storageBucket: "controle-de-estoque-app-8382c.firebasestorage.app",
    messagingSenderId: "110865869405",
    appId: "1:110865869405:web:4d4ef71dbf06ddb834bbb4",
    measurementId: "G-3N3YYRJ21F"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

// --- 2. Inicialização do Segundo Firebase (Banco Oficial - Elétrica App) ---
const eletricaFirebaseConfig = {
    apiKey: "AIzaSyB_w4-z_onAEUf10ROfYCmvnm6Fkkp2sYo",
    authDomain: "eletrica-8c96e.firebaseapp.com",
    projectId: "eletrica-8c96e",
    storageBucket: "eletrica-8c96e.firebasestorage.app",
    messagingSenderId: "456815528430",
    appId: "1:456815528430:web:4cf873dc8071c9a2bbe6ff"
};

const eletricaApp = firebase.initializeApp(eletricaFirebaseConfig, "eletricaApp");
const dbEletrica = eletricaApp.firestore();

// --- Controle Global do Leitor de Código de Barras pela Câmera ---
let html5QrCode = null;

window.iniciarLeitor = function (targetInputId) {
    const modal = document.getElementById('scannerModal');
    if (!modal) return;

    modal.style.display = 'flex';

    if (html5QrCode) {
        try {
            html5QrCode.clear();
        } catch (e) {}
    }

    html5QrCode = new Html5Qrcode("reader");

    const config = {
        fps: 10,
        qrbox: { width: 250, height: 140 },
        formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.QR_CODE
        ]
    };

    html5QrCode.start(
        { facingMode: "environment" },
        config,
        (decodedText) => {
            if (navigator.vibrate) {
                navigator.vibrate(150);
            }

            const targetInput = document.getElementById(targetInputId);
            if (targetInput) {
                // Se leu código na conferência ERP, muda o filtro para "Todos" para garantir que o item apareça
                if (targetInputId === 'erpSearchInput') {
                    const allPillBtn = document.querySelector('#erpReport .pill-btn[data-erp-filter="all"]');
                    if (allPillBtn && !allPillBtn.classList.contains('active')) {
                        allPillBtn.click();
                    }
                }

                targetInput.value = decodedText.trim();
                targetInput.dispatchEvent(new Event('input'));
            }

            pararLeitor();

            if (targetInputId === 'productCode') {
                const qtyCadastro = document.getElementById('productQuantity');
                if (qtyCadastro) qtyCadastro.focus();
            } else if (targetInputId === 'withdrawalProductCode') {
                const qtyRetirada = document.getElementById('withdrawalQuantity');
                if (qtyRetirada) qtyRetirada.focus();
            }
        },
        () => {}
    ).catch((err) => {
        console.error("Erro ao abrir câmera:", err);
        alert("Não foi possível acessar a câmera. Verifique as permissões do navegador e se o site está em HTTPS.");
        modal.style.display = 'none';
    });
};

window.pararLeitor = function () {
    const modal = document.getElementById('scannerModal');
    if (html5QrCode) {
        html5QrCode.stop()
            .then(() => {
                html5QrCode.clear();
                if (modal) modal.style.display = 'none';
            })
            .catch(() => {
                if (modal) modal.style.display = 'none';
            });
    } else if (modal) {
        modal.style.display = 'none';
    }
};

// --- Lógica da página de Login e Dashboard ---
document.addEventListener('DOMContentLoaded', () => {

    const passwordToggle = document.getElementById('passwordToggle');
    const passwordInput = document.getElementById('password');

    if (passwordToggle && passwordInput) {
        passwordToggle.addEventListener('click', () => {
            const type = passwordInput.getAttribute('type') === 'password' ? 'text' : 'password';
            passwordInput.setAttribute('type', type);
            passwordToggle.textContent = type === 'password' ? 'visibility' : 'visibility_off';
        });
    }

    // --- Lógica da Página de Login ---
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', (event) => {
            event.preventDefault();
            const email = loginForm['email'].value;
            const password = loginForm['password'].value;
            const loginMessage = document.getElementById('loginMessage');

            auth.signInWithEmailAndPassword(email, password)
                .then(() => {
                    loginMessage.textContent = 'Login bem-sucedido! Redirecionando...';
                    loginMessage.style.color = 'green';
                    window.location.href = 'dashboard.html';
                })
                .catch((error) => {
                    console.error("Erro de login:", error);
                    loginMessage.textContent = 'Erro ao fazer login. Verifique seu e-mail e senha.';
                    loginMessage.style.color = 'red';
                });
        });
    }

    // --- Lógica da Página de Dashboard ---
    const dashboardContainer = document.querySelector('.dashboard-container');
    if (dashboardContainer) {
        let products = [];
        let history = [];
        let users = [];
        let erpReportData = null; // Guarda o relatório importado do PDF
        let currentErpFilter = 'all';
        let currentUserRole = '';

        const inventoryTableBody = document.getElementById('inventoryTableBody');
        const historyTableBody = document.getElementById('historyTableBody');
        const formMessage = document.getElementById('formMessagem');

        // =========================================================================
        // 1. CADASTRO / ENTRADA: Busca automática pelo Código / Código de Barras
        // =========================================================================
        const productCodeInput = document.getElementById('productCode');
        const productNameInput = document.getElementById('productName');
        const productLocationInput = document.getElementById('productLocation');
        let timeoutBuscaCadastro = null;

        async function consultarCodigoNoBanco(codigoDigitado) {
            if (!codigoDigitado) {
                if (formMessage) formMessage.textContent = '';
                return;
            }

            const localMatch = products.find(p => p.codigo && p.codigo.toLowerCase() === codigoDigitado.toLowerCase());
            if (localMatch) {
                productNameInput.value = localMatch.nome;
                if (productLocationInput && !productLocationInput.value.trim() && localMatch.localizacao) {
                    productLocationInput.value = localMatch.localizacao;
                }
                if (formMessage) {
                    formMessage.textContent = `ℹ️ Produto já no estoque (Saldo atual: ${localMatch.quantidade}). Ao adicionar, a quantidade será somada.`;
                    formMessage.style.color = '#2563eb';
                }
                return;
            }

            if (formMessage) {
                formMessage.textContent = '🔍 Buscando código no banco de dados...';
                formMessage.style.color = '#2563eb';
            }

            try {
                let snap = await dbEletrica.collection('produtos')
                    .where('codigo', '==', codigoDigitado)
                    .limit(1)
                    .get();

                if (snap.empty && codigoDigitado !== codigoDigitado.toUpperCase()) {
                    snap = await dbEletrica.collection('produtos')
                        .where('codigo', '==', codigoDigitado.toUpperCase())
                        .limit(1)
                        .get();
                }

                if (!snap.empty) {
                    const dadosOficiais = snap.docs[0].data();
                    productNameInput.value = dadosOficiais.nome || '';

                    if (productLocationInput && !productLocationInput.value.trim() && dadosOficiais.localUso) {
                        productLocationInput.value = dadosOficiais.localUso;
                    }

                    if (formMessage) {
                        formMessage.textContent = `✅ Item encontrado: ${dadosOficiais.nome}`;
                        formMessage.style.color = 'green';
                    }
                } else if (formMessage) {
                    formMessage.textContent = '⚠️ Código não encontrado no banco. Digite o nome para cadastrar.';
                    formMessage.style.color = '#d97706';
                }
            } catch (erro) {
                console.error('Erro ao buscar código no Elétrica App:', erro);
                if (formMessage) {
                    formMessage.textContent = 'Erro ao consultar banco de dados.';
                    formMessage.style.color = 'red';
                }
            }
        }

        if (productCodeInput && productNameInput) {
            productCodeInput.addEventListener('input', (e) => {
                const codigoDigitado = e.target.value.trim();
                clearTimeout(timeoutBuscaCadastro);
                timeoutBuscaCadastro = setTimeout(() => {
                    consultarCodigoNoBanco(codigoDigitado);
                }, 350);
            });

            productCodeInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    clearTimeout(timeoutBuscaCadastro);
                    consultarCodigoNoBanco(productCodeInput.value.trim());
                    document.getElementById('productQuantity').focus();
                }
            });
        }

        // =========================================================================
        // 2. RETIRADA / BAIXA: Busca por Nome ou Código / Código de Barras
        // =========================================================================
        const withdrawalCodeInput = document.getElementById('withdrawalProductCode');
        const displayProductName = document.getElementById('displayProductName');
        const withdrawalProductIdHidden = document.getElementById('withdrawalProductId');

        function populateProductsDatalist() {
            const datalist = document.getElementById('productsDatalist');
            if (!datalist) return;
            datalist.innerHTML = '';

            products.forEach(p => {
                const option = document.createElement('option');
                option.value = p.nome;
                option.textContent = `Cód: ${p.codigo || '-'} | Estoque: ${p.quantidade}`;
                datalist.appendChild(option);
            });
        }

        function buscarProdutoRetirada(termoDigitado) {
            const term = termoDigitado.trim().toLowerCase();

            if (!term) {
                displayProductName.textContent = "";
                withdrawalProductIdHidden.value = "";
                return null;
            }

            let found = products.find(p => p.codigo && p.codigo.toLowerCase() === term);

            if (!found) {
                found = products.find(p => p.nome && p.nome.toLowerCase() === term);
            }

            if (!found) {
                found = products.find(p => p.nome && p.nome.toLowerCase().includes(term));
            }

            if (found) {
                displayProductName.textContent = `✅ Produto: ${found.nome} (Cód: ${found.codigo || 'N/A'} | Estoque: ${found.quantidade})`;
                displayProductName.style.color = found.quantidade > 0 ? "green" : "orange";
                withdrawalProductIdHidden.value = found.id;
            } else {
                displayProductName.textContent = "❌ Produto não encontrado no estoque";
                displayProductName.style.color = "red";
                withdrawalProductIdHidden.value = "";
            }

            return found;
        }

        if (withdrawalCodeInput) {
            withdrawalCodeInput.addEventListener('input', (e) => {
                buscarProdutoRetirada(e.target.value);
            });

            withdrawalCodeInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const found = buscarProdutoRetirada(withdrawalCodeInput.value);
                    if (found) {
                        document.getElementById('withdrawalQuantity').focus();
                    }
                }
            });
        }

        // Elementos de filtro do histórico
        const filterTypeSelect = document.getElementById('filterType');
        const filterDayInput = document.getElementById('filterDay');
        const filterMonthInput = document.getElementById('filterMonth');
        const filterProductSelect = document.getElementById('filterProduct');
        const applyFilterBtn = document.getElementById('applyFilterBtn');
        const clearFilterBtn = document.getElementById('clearFilterBtn');

        // --- FUNÇÃO: setupUI() ---
        function setupUI(role) {
            document.querySelectorAll('.tab-content').forEach(tab => tab.style.display = 'none');
            document.querySelectorAll('.tab-button').forEach(button => button.classList.remove('active'));

            const withdrawalTabButton = document.querySelector('button[onclick="showTab(\'withdrawals\')"]');
            const erpTabButton = document.querySelector('button[onclick="showTab(\'erpReport\')"]');
            const userTabButton = document.querySelector('button[onclick="showTab(\'users\')"]');
            const historyTabButton = document.querySelector('button[onclick="showTab(\'history\')"]');
            const productForm = document.querySelector('#productForm');
            const colum_action = document.querySelector('#colum_action');

            if (role === 'common') {
                if (withdrawalTabButton) withdrawalTabButton.style.display = 'none';
                if (erpTabButton) erpTabButton.style.display = 'none';
                if (historyTabButton) historyTabButton.style.display = 'none';
                if (userTabButton) userTabButton.style.display = 'none';
                if (productForm) productForm.style.display = 'none';
                if (colum_action) colum_action.style.display = 'none';

                const withdrawalsTab = document.getElementById('withdrawals');
                if (withdrawalsTab) {
                    withdrawalsTab.style.display = 'block';
                }
            } else { // role === 'admin'
                if (withdrawalTabButton) withdrawalTabButton.style.display = 'block';
                if (erpTabButton) erpTabButton.style.display = 'block';
                if (historyTabButton) historyTabButton.style.display = 'block';
                if (userTabButton) userTabButton.style.display = 'block';
                if (productForm) productForm.style.display = 'block';
                if (colum_action) colum_action.style.display = 'table-cell';

                const withdrawalsTab = document.getElementById('withdrawals');
                if (withdrawalsTab) {
                    withdrawalsTab.style.display = 'block';
                    if (withdrawalTabButton) withdrawalTabButton.classList.add('active');
                }
            }
        }

        function setupRealtimeListeners() {
            db.collection('products').onSnapshot(snapshot => {
                products = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                renderProducts();
                populateProductFilterDropdown();
                populateProductsDatalist();
                if (erpReportData) {
                    renderErpReport(); // Atualiza automaticamente a comparação se o estoque mudar
                }
            }, error => {
                console.error("Erro ao carregar produtos:", error);
            });

            db.collection('history').orderBy('date', 'desc').onSnapshot(snapshot => {
                history = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                renderHistory();
            }, error => {
                console.error("Erro ao carregar histórico:", error);
            });

            db.collection('users').onSnapshot(snapshot => {
                users = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            }, error => {
                console.error("Erro ao carregar usuários:", error);
            });

            // Listener da última conferência de PDF salva no Firebase
            db.collection('erp_reconciliation').doc('latest').onSnapshot(doc => {
                if (doc.exists) {
                    erpReportData = doc.data();
                    renderErpReport();
                }
            }, error => {
                console.error("Erro ao carregar conferência ERP:", error);
            });
        }

        // =========================================================================
        // 3. MÓDULO DE CONFERÊNCIA E AJUSTE DO PDF DA EMPRESA (MAXICON / ERP)
        // =========================================================================
        const processPdfBtn = document.getElementById('processPdfBtn');
        const erpPdfInput = document.getElementById('erpPdfInput');
        const erpSearchInput = document.getElementById('erpSearchInput');
        const exportErpFullPdfBtn = document.getElementById('exportErpFullPdfBtn');
        const exportErpDiffPdfBtn = document.getElementById('exportErpDiffPdfBtn');

        // Extrai itens do PDF Maxicon usando coordenadas X/Y para não misturar colunas
        async function extrairItensDoPdfMaxicon(file) {
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
            const itensMap = new Map();
            let reportDate = '';

            for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
                const page = await pdf.getPage(pageNum);
                const textContent = await page.getTextContent();

                // Detecta cabeçalho da tabela nesta página para achar os limites X das colunas
                let xDesc = 85;
                let xUnid = 350;
                let xQtd = 395;
                let xValor = 465;
                let xPreco = 530;

                textContent.items.forEach(item => {
                    const txt = item.str.trim();
                    const x = item.transform[4];
                    if (!reportDate && /^\d{2}\/\d{2}\/\d{4}$/.test(txt)) {
                        reportDate = txt;
                    }
                    if (txt === 'DESCRICAO') xDesc = x - 5;
                    else if (txt === 'UNID') xUnid = x - 8;
                    else if (txt === 'QUANTIDADE') xQtd = x - 15;
                    else if (txt === 'VALOR') xValor = x - 15;
                    else if (txt === 'PRECO MEDIO' || txt === 'PRECO') xPreco = x - 15;
                });

                // Agrupa fragmentos de texto por linha (eixo Y com tolerância de 3.5px)
                const lines = [];
                textContent.items.forEach(item => {
                    const txt = item.str.trim();
                    if (!txt) return;
                    const x = item.transform[4];
                    const y = item.transform[5];

                    let line = lines.find(l => Math.abs(l.y - y) < 3.5);
                    if (!line) {
                        line = { y, tokens: [] };
                        lines.push(line);
                    }
                    line.tokens.push({ x, text: txt });
                });

                // Ordena de cima para baixo (Y decrescente no PDF)
                lines.sort((a, b) => b.y - a.y);

                let currentItem = null;

                for (const line of lines) {
                    line.tokens.sort((a, b) => a.x - b.x);
                    const fullLineText = line.tokens.map(t => t.text).join(' ');

                    // Ignora cabeçalhos e rodapés
                    if (
                        fullLineText.includes('MAXICON SYSTEMS') ||
                        fullLineText.includes('RELATORIO DE ESTOQUE') ||
                        fullLineText.includes('FRANGOS PIONEIRO') ||
                        fullLineText.includes('DESCRICAO') ||
                        fullLineText.includes('TOTAL LOCAL') ||
                        fullLineText.includes('TOTAL DA EMPRESA') ||
                        fullLineText.includes('TOTAL GERAL') ||
                        fullLineText.includes('CNPJ:')
                    ) {
                        continue;
                    }

                    let codeCol = '';
                    let descCol = '';
                    let unidCol = '';
                    let qtdCol = '';
                    let precoCol = '';

                    for (const t of line.tokens) {
                        if (t.x < xDesc) {
                            codeCol += t.text;
                        } else if (t.x >= xDesc && t.x < xUnid) {
                            descCol += (descCol ? ' ' : '') + t.text;
                        } else if (t.x >= xUnid && t.x < xQtd) {
                            unidCol += t.text;
                        } else if (t.x >= xQtd && t.x < xValor) {
                            qtdCol += t.text;
                        } else if (t.x >= xPreco) {
                            precoCol += t.text;
                        }
                    }

                    const cleanCode = codeCol.replace(/[^\d]/g, '');

                    // Nova linha de produto (código numérico com 4+ dígitos)
                    if (cleanCode.length >= 4 && (qtdCol || descCol)) {
                        if (currentItem && currentItem.codigo) {
                            itensMap.set(currentItem.codigo, currentItem);
                        }

                        const qtdNum = parseFloat(qtdCol.replace(/\./g, '').replace(',', '.')) || 0;
                        const precoNum = parseFloat(precoCol.replace(/\./g, '').replace(',', '.')) || 0;

                        currentItem = {
                            codigo: cleanCode,
                            descricao: descCol.trim(),
                            unidade: unidCol.trim() || 'UN',
                            qtdPdf: qtdNum,
                            precoMedio: precoNum,
                            ajustado: false,
                            observacao: ''
                        };
                    } else if (currentItem && descCol && !cleanCode) {
                        // Continuação da descrição quebrada em 2 linhas
                        currentItem.descricao = (currentItem.descricao + ' ' + descCol).trim();
                        if (!currentItem.unidade && unidCol) currentItem.unidade = unidCol.trim();
                        if (currentItem.qtdPdf === 0 && qtdCol) {
                            currentItem.qtdPdf = parseFloat(qtdCol.replace(/\./g, '').replace(',', '.')) || 0;
                        }
                    }
                }

                if (currentItem && currentItem.codigo) {
                    itensMap.set(currentItem.codigo, currentItem);
                }
            }

            return {
                reportDate: reportDate || new Date().toLocaleDateString('pt-BR'),
                items: Array.from(itensMap.values())
            };
        }

        if (processPdfBtn) {
            processPdfBtn.addEventListener('click', async () => {
                const file = erpPdfInput.files[0];
                if (!file) {
                    alert('Selecione o arquivo PDF de estoque da empresa primeiro.');
                    return;
                }

                processPdfBtn.disabled = true;
                processPdfBtn.textContent = 'Lendo PDF...';

                try {
                    const extracted = await extrairItensDoPdfMaxicon(file);

                    if (!extracted.items.length) {
                        alert('Não foi possível identificar itens na tabela deste PDF. Verifique se é o relatório RES053.');
                        return;
                    }

                    const payload = {
                        fileName: file.name,
                        reportDate: extracted.reportDate,
                        uploadedAt: new Date().toLocaleString('pt-BR'),
                        uploadedBy: auth.currentUser ? auth.currentUser.email : 'Admin',
                        items: extracted.items
                    };

                    await db.collection('erp_reconciliation').doc('latest').set(payload);
                    alert(`✅ PDF processado com sucesso! ${extracted.items.length} itens carregados para comparação.`);
                } catch (err) {
                    console.error('Erro ao ler PDF:', err);
                    alert('Erro ao processar o arquivo PDF. Verifique o console para detalhes.');
                } finally {
                    processPdfBtn.disabled = false;
                    processPdfBtn.innerHTML = '<span class="material-icons" style="font-size: 18px;">upload_file</span> Processar PDF';
                }
            });
        }

        function getErpComparisonRows() {
            if (!erpReportData || !Array.isArray(erpReportData.items)) return [];

            const pdfCodes = new Set();
            const rows = erpReportData.items.map((erpItem, index) => {
                pdfCodes.add(erpItem.codigo);
                const sysProd = products.find(p => p.codigo && p.codigo.trim() === erpItem.codigo);

                let status = 'ok'; // ok | diff | missing | adjusted
                let sysQty = sysProd ? Number(sysProd.quantidade) : null;
                let diff = sysProd ? (sysQty - erpItem.qtdPdf) : -erpItem.qtdPdf;

                if (!sysProd) {
                    status = 'missing';
                } else if (erpItem.ajustado) {
                    status = 'adjusted';
                } else if (sysQty !== erpItem.qtdPdf) {
                    status = 'diff';
                }

                return {
                    index,
                    codigo: erpItem.codigo,
                    descricao: erpItem.descricao,
                    unidade: erpItem.unidade || 'UN',
                    qtdPdf: erpItem.qtdPdf,
                    precoMedio: erpItem.precoMedio || 0,
                    sysProd,
                    sysQty,
                    diff,
                    status,
                    ajustado: !!erpItem.ajustado
                };
            });

            // Também inclui itens que estão no site mas não apareceram no PDF
            products.forEach(p => {
                const code = (p.codigo || '').trim();
                if (code && !pdfCodes.has(code)) {
                    rows.push({
                        index: -1,
                        codigo: code,
                        descricao: p.nome,
                        unidade: 'UN',
                        qtdPdf: 0,
                        precoMedio: 0,
                        sysProd: p,
                        sysQty: Number(p.quantidade),
                        diff: Number(p.quantidade),
                        status: 'only_local',
                        ajustado: false
                    });
                }
            });

            return rows;
        }

        function renderErpReport() {
            const tbody = document.getElementById('erpTableBody');
            const infoLabel = document.getElementById('erpLastImportInfo');
            if (!tbody || !erpReportData) return;

            if (infoLabel) {
                infoLabel.innerHTML = `📄 Arquivo: <strong>${erpReportData.fileName}</strong> | Data do Relatório: <strong>${erpReportData.reportDate}</strong> | Importado em: ${erpReportData.uploadedAt}`;
            }

            const allRows = getErpComparisonRows();
            const searchTerm = (erpSearchInput ? erpSearchInput.value : '').trim().toLowerCase();

            // Atualiza contadores dos cards
            const totalPdf = erpReportData.items.length;
            const diffCount = allRows.filter(r => r.status === 'diff').length;
            const missingCount = allRows.filter(r => r.status === 'missing').length;
            const okCount = allRows.filter(r => r.status === 'ok' || r.status === 'adjusted').length;

            document.getElementById('erpStatTotal').textContent = totalPdf;
            document.getElementById('erpStatDiff').textContent = diffCount;
            document.getElementById('erpStatMissing').textContent = missingCount;
            document.getElementById('erpStatOk').textContent = okCount;

            // Filtra conforme aba selecionada e busca
            const filtered = allRows.filter(r => {
                if (searchTerm && !r.codigo.toLowerCase().includes(searchTerm) && !r.descricao.toLowerCase().includes(searchTerm)) {
                    return false;
                }
                if (currentErpFilter === 'pending') return r.status === 'diff' || r.status === 'missing' || r.status === 'only_local';
                if (currentErpFilter === 'diff') return r.status === 'diff';
                if (currentErpFilter === 'missing') return r.status === 'missing';
                if (currentErpFilter === 'ok') return r.status === 'ok' || r.status === 'adjusted';
                return true;
            });

            if (filtered.length === 0) {
                tbody.innerHTML = `<tr><td colspan="7" class="no-products">Nenhum item encontrado para este filtro.</td></tr>`;
                return;
            }

            tbody.innerHTML = '';

            filtered.forEach(row => {
                const tr = document.createElement('tr');

                let badgeHtml = '';
                if (row.status === 'ok') badgeHtml = '<span class="erp-badge badge-ok">✔ Igual</span>';
                else if (row.status === 'adjusted') badgeHtml = '<span class="erp-badge badge-adjusted">✅ Ajustado</span>';
                else if (row.status === 'diff') badgeHtml = '<span class="erp-badge badge-diff">⚠️ Divergente</span>';
                else if (row.status === 'missing') badgeHtml = '<span class="erp-badge badge-missing">➕ Não Cadastrado</span>';
                else if (row.status === 'only_local') badgeHtml = '<span class="erp-badge badge-local">ℹ️ Só no Sistema</span>';

                const diffFormatted = row.diff > 0 ? `+${row.diff}` : `${row.diff}`;
                const diffStyle = row.diff !== 0 ? 'color: #dc3545; font-weight: bold;' : 'color: #28a745; font-weight: bold;';

                let sysQtyCell = '';
                let actionsCell = '';

                if (row.status === 'missing') {
                    sysQtyCell = `<span style="color:#888;">Não cadastrado</span>`;
                    actionsCell = `
                        <button type="button" class="btn-mini btn-import" onclick="importarItemErpParaSistema(${row.index})">
                            Cadastrar (${row.qtdPdf})
                        </button>
                    `;
                } else {
                    sysQtyCell = `
                        <input type="number" min="0" value="${row.sysQty}" id="erpQtyInput_${row.codigo}"
                            class="erp-inline-input">
                    `;

                    actionsCell = `
                        <div class="erp-row-actions">
                            <button type="button" class="btn-mini btn-save" title="Salvar nova quantidade no sistema"
                                onclick="salvarAjusteErp('${row.codigo}', ${row.index})">
                                Salvar
                            </button>
                            ${row.index >= 0 && row.sysQty !== row.qtdPdf ? `
                                <button type="button" class="btn-mini btn-sync-pdf" title="Igualar sistema com o PDF (${row.qtdPdf})"
                                    onclick="igualarComPdfErp('${row.codigo}', ${row.index}, ${row.qtdPdf})">
                                    Usar PDF
                                </button>
                            ` : ''}
                        </div>
                    `;
                }

                tr.innerHTML = `
                    <td><strong>${row.codigo}</strong></td>
                    <td style="text-align: left;">${row.descricao}</td>
                    <td>${row.qtdPdf} <small>(${row.unidade})</small></td>
                    <td>${sysQtyCell}</td>
                    <td style="${diffStyle}">${diffFormatted}</td>
                    <td>${badgeHtml}</td>
                    <td>${actionsCell}</td>
                `;
                tbody.appendChild(tr);
            });
        }

        // Salva edição manual da quantidade no estoque principal e marca item como ajustado
        window.salvarAjusteErp = async function (codigo, erpIndex) {
            const input = document.getElementById(`erpQtyInput_${codigo}`);
            if (!input) return;
            const novaQtd = parseInt(input.value, 10);
            if (isNaN(novaQtd) || novaQtd < 0) {
                alert('Informe uma quantidade válida.');
                return;
            }

            const sysProd = products.find(p => p.codigo && p.codigo.trim() === codigo);
            if (!sysProd) return;

            try {
                await db.collection('products').doc(sysProd.id).update({ quantidade: novaQtd });

                if (erpIndex >= 0 && erpReportData && erpReportData.items[erpIndex]) {
                    erpReportData.items[erpIndex].ajustado = true;
                    await db.collection('erp_reconciliation').doc('latest').update({
                        items: erpReportData.items
                    });
                }
            } catch (err) {
                console.error('Erro ao salvar ajuste:', err);
                alert('Erro ao salvar ajuste no banco.');
            }
        };

        // Copia a quantidade que veio no PDF da empresa direto para o sistema web
        window.igualarComPdfErp = async function (codigo, erpIndex, qtdPdf) {
            const input = document.getElementById(`erpQtyInput_${codigo}`);
            if (input) input.value = qtdPdf;
            await window.salvarAjusteErp(codigo, erpIndex);
        };

        // Cadastra no estoque web um item que estava no PDF mas ainda não existia no site
        window.importarItemErpParaSistema = async function (erpIndex) {
            if (!erpReportData || !erpReportData.items[erpIndex]) return;
            const item = erpReportData.items[erpIndex];

            try {
                await db.collection('products').add({
                    codigo: item.codigo,
                    nome: item.descricao,
                    quantidade: item.qtdPdf,
                    minimo: 0,
                    localizacao: 'Almoxarifado / Manutenção'
                });

                erpReportData.items[erpIndex].ajustado = true;
                await db.collection('erp_reconciliation').doc('latest').update({
                    items: erpReportData.items
                });
            } catch (err) {
                console.error('Erro ao importar item:', err);
                alert('Erro ao cadastrar item no estoque.');
            }
        };

        // Filtros em pílulas da aba ERP
        document.querySelectorAll('.pill-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.pill-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                currentErpFilter = btn.getAttribute('data-erp-filter');
                renderErpReport();
            });
        });

        if (erpSearchInput) {
            erpSearchInput.addEventListener('input', () => renderErpReport());
        }

        // Geração do PDF Completo ou Só Divergências
        function gerarPdfConferenciaErp(apenasDivergencias = false) {
            if (!erpReportData) {
                alert('Importe um PDF de estoque primeiro.');
                return;
            }

            const { jsPDF } = window.jspdf;
            const doc = new jsPDF('p', 'mm', 'a4');
            const rows = getErpComparisonRows().filter(r => {
                if (!apenasDivergencias) return true;
                return r.diff !== 0 || r.status === 'missing' || r.status === 'only_local';
            });

            const titulo = apenasDivergencias
                ? 'Relatório de Divergências de Estoque (Conferência ERP x Sistema)'
                : 'Relatório Completo de Estoque Conferido e Atualizado';

            doc.setFillColor(15, 23, 42);
            doc.rect(0, 0, 210, 24, 'F');
            doc.setTextColor(255, 255, 255);
            doc.setFontSize(13);
            doc.text(titulo, 14, 11);
            doc.setFontSize(9);
            doc.text(`Ref. PDF Empresa: ${erpReportData.reportDate} | Emitido em: ${new Date().toLocaleString('pt-BR')} | Itens: ${rows.length}`, 14, 18);

            const bodyData = rows.map(r => {
                let statusTexto = 'Igual';
                if (r.status === 'adjusted') statusTexto = 'Ajustado';
                else if (r.status === 'diff') statusTexto = 'Divergente';
                else if (r.status === 'missing') statusTexto = 'Não Cadastrado';
                else if (r.status === 'only_local') statusTexto = 'Só no Sistema';

                return [
                    r.codigo,
                    r.descricao,
                    `${r.qtdPdf} ${r.unidade}`,
                    r.sysQty !== null ? `${r.sysQty}` : '-',
                    r.diff > 0 ? `+${r.diff}` : `${r.diff}`,
                    statusTexto,
                    r.sysProd && r.sysProd.localizacao ? r.sysProd.localizacao : '-'
                ];
            });

            doc.autoTable({
                startY: 28,
                head: [['Código', 'Descrição', 'Qtd ERP', 'Qtd Real', 'Dif.', 'Status', 'Localização']],
                body: bodyData,
                styles: { fontSize: 7.5, cellPadding: 2 },
                headStyles: { fillColor: [0, 123, 255], textColor: 255 },
                alternateRowStyles: { fillColor: [245, 247, 250] },
                columnStyles: {
                    0: { cellWidth: 20 },
                    1: { cellWidth: 68 },
                    2: { cellWidth: 18, halign: 'center' },
                    3: { cellWidth: 18, halign: 'center' },
                    4: { cellWidth: 14, halign: 'center' },
                    5: { cellWidth: 24, halign: 'center' },
                    6: { cellWidth: 24 }
                },
                didDrawPage: function (data) {
                    const pageCount = doc.internal.getNumberOfPages();
                    doc.setFontSize(8);
                    doc.setTextColor(100);
                    doc.text('produzido por Fernando Maciel', 14, 290);
                    doc.text(`Página ${data.pageNumber} de ${pageCount}`, 175, 290);
                }
            });

            const fileName = apenasDivergencias
                ? `Divergencias_Estoque_${new Date().toISOString().slice(0, 10)}.pdf`
                : `Estoque_Completo_Atualizado_${new Date().toISOString().slice(0, 10)}.pdf`;

            doc.save(fileName);
        }

        if (exportErpFullPdfBtn) {
            exportErpFullPdfBtn.addEventListener('click', () => gerarPdfConferenciaErp(false));
        }
        if (exportErpDiffPdfBtn) {
            exportErpDiffPdfBtn.addEventListener('click', () => gerarPdfConferenciaErp(true));
        }

        // =========================================================================
        // RESTANTE DO CÓDIGO (TABELAS, EDIÇÃO, RETIRADA, USUÁRIOS, HISTÓRICO)
        // =========================================================================
        function populateProductFilterDropdown() {
            if (!filterProductSelect) return;
            filterProductSelect.innerHTML = `<option value="">Todos os Produtos</option>`;
            products.forEach(product => {
                const option = document.createElement('option');
                option.value = product.nome;
                option.textContent = product.nome;
                filterProductSelect.appendChild(option);
            });
        }

        function renderProducts() {
            if (!inventoryTableBody) return;

            const inventorySearchInput = document.getElementById('inventorySearch');
            if (inventorySearchInput) inventorySearchInput.value = '';

            inventoryTableBody.innerHTML = '';

            products.sort((a, b) => a.nome.localeCompare(b.nome));

            let lowStockItemsCount = 0;

            if (products.length === 0) {
                const colspanValue = currentUserRole === 'admin' ? 6 : 5;
                inventoryTableBody.innerHTML = `<tr><td colspan="${colspanValue}" class="no-products">Nenhum produto cadastrado.</td></tr>`;
                return;
            }

            products.forEach(product => {
                const row = document.createElement('tr');

                const minStock = product.minimo || 0;
                const isLowStock = product.quantidade <= minStock;

                if (isLowStock) lowStockItemsCount++;

                const qtyClass = isLowStock ? 'class="low-stock-alert"' : '';
                const alertIcon = isLowStock ? '⚠️' : '';

                let rowContent = `
                    <td>${product.codigo || 'N/A'}</td>
                    <td>${product.nome}</td>
                    <td ${qtyClass}>${product.quantidade} ${alertIcon}</td>
                    <td>${minStock}</td>
                    <td>${product.localizacao || 'Não definida'}</td>
                `;

                if (currentUserRole === 'admin') {
                    rowContent += `
                        <td>
                            <div class="action-buttons">
                                <button class="edit-button" onclick="editProduct('${product.id}')">Editar</button>
                                <button class="delete-button" onclick="deleteProduct('${product.id}')">Excluir</button>
                            </div>
                        </td>`;
                }

                row.innerHTML = rowContent;
                inventoryTableBody.appendChild(row);
            });

            const alertArea = document.getElementById('stockAlertArea');
            if (alertArea) {
                if (lowStockItemsCount > 0) {
                    alertArea.innerHTML = `
                        <div class="alert-banner">
                            <span class="material-icons">warning</span>
                            Atenção: Existem ${lowStockItemsCount} produtos com estoque baixo ou no limite!
                        </div>`;
                } else {
                    alertArea.innerHTML = '';
                }
            }
        }

        function renderHistory(filteredHistory) {
            if (!historyTableBody) return;
            historyTableBody.innerHTML = '';
            const dataToRender = filteredHistory || history;

            if (dataToRender.length === 0) {
                historyTableBody.innerHTML = `<tr><td colspan="6" class="no-products">Nenhuma movimentação registrada.</td></tr>`;
                return;
            }

            dataToRender.forEach(item => {
                const row = document.createElement('tr');
                const formattedDate = (item.date && typeof item.date.toDate === 'function')
                    ? item.date.toDate().toLocaleString()
                    : 'Erro de Data';

                const isBaixado = item.baixaErp === true;
                if (isBaixado) {
                    row.classList.add('history-row-checked');
                }

                row.innerHTML = `
                    <td>${formattedDate}</td>
                    <td>${item.user}</td>
                    <td>${item.productName}</td>
                    <td>${item.quantity}</td>
                    <td>${item.location}</td>
                    <td>
                        <label class="erp-checkin-label" title="Marcar se já foi dada baixa no Maxicon/ERP">
                            <input type="checkbox" class="erp-checkin-checkbox"
                                ${isBaixado ? 'checked' : ''}
                                onchange="alternarBaixaErp('${item.id}', this.checked)">
                            <span>${isBaixado ? 'Baixado' : 'Pendente'}</span>
                        </label>
                    </td>
                `;
                historyTableBody.appendChild(row);
            });
        }

        // Função global que salva o status no Firestore ao marcar/desmarcar o check-in
        window.alternarBaixaErp = async function (historyId, status) {
            try {
                await db.collection('history').doc(historyId).update({
                    baixaErp: status,
                    baixaErpPor: auth.currentUser ? auth.currentUser.email : 'Admin',
                    baixaErpData: status ? firebase.firestore.Timestamp.now() : null
                });
            } catch (error) {
                console.error("Erro ao atualizar check-in de baixa no ERP:", error);
                alert("Não foi possível salvar o status no banco de dados.");
            }
        };

        async function fetchAndRenderHistory(appliedFilters = {}) {
            let historyQuery = db.collection('history').orderBy('date', 'desc');
            try {
                const snapshot = await historyQuery.get();
                let filteredHistory = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

                if (appliedFilters.type === 'pending_erp') {
                    filteredHistory = filteredHistory.filter(item => item.baixaErp !== true);
                } else if (appliedFilters.type === 'done_erp') {
                    filteredHistory = filteredHistory.filter(item => item.baixaErp === true);
                } else if (appliedFilters.type === 'day' && appliedFilters.value) {
                    const selectedDate = new Date(appliedFilters.value + 'T00:00:00');
                    const nextDay = new Date(selectedDate);
                    nextDay.setDate(selectedDate.getDate() + 1);
                    filteredHistory = filteredHistory.filter(item => {
                        const itemDate = item.date.toDate();
                        return itemDate >= selectedDate && itemDate < nextDay;
                    });
                } else if (appliedFilters.type === 'month' && appliedFilters.value) {
                    const [year, month] = appliedFilters.value.split('-').map(Number);
                    filteredHistory = filteredHistory.filter(item => {
                        const itemDate = item.date.toDate();
                        return itemDate.getFullYear() === year && (itemDate.getMonth() + 1) === month;
                    });
                } else if (appliedFilters.type === 'product' && appliedFilters.value) {
                    const filterValueLower = appliedFilters.value.toLowerCase();
                    filteredHistory = filteredHistory.filter(item =>
                        item.productName && item.productName.toLowerCase().includes(filterValueLower)
                    );
                }
                renderHistory(filteredHistory);
            } catch (error) {
                console.error("Erro ao buscar histórico filtrado:", error);
            }
        }

        if (applyFilterBtn) {
            applyFilterBtn.addEventListener('click', () => {
                const filterType = filterTypeSelect.value;
                let filterValue = '';
                if (filterType === 'day') filterValue = filterDayInput.value;
                else if (filterType === 'month') filterValue = filterMonthInput.value;
                else if (filterType === 'product') filterValue = filterProductSelect.value;
                fetchAndRenderHistory({ type: filterType, value: filterValue });
            });
        }

        if (clearFilterBtn) {
            clearFilterBtn.addEventListener('click', () => {
                filterTypeSelect.value = 'all';
                filterDayInput.style.display = 'none';
                filterMonthInput.style.display = 'none';
                filterProductSelect.style.display = 'none';
                filterDayInput.value = '';
                filterMonthInput.value = '';
                filterProductSelect.value = '';
                fetchAndRenderHistory();
            });
        }

        if (filterTypeSelect) {
            filterTypeSelect.addEventListener('change', (e) => {
                const filterType = e.target.value;
                filterDayInput.style.display = 'none';
                filterMonthInput.style.display = 'none';
                filterProductSelect.style.display = 'none';
                if (filterType === 'day') filterDayInput.style.display = 'block';
                else if (filterType === 'month') filterMonthInput.style.display = 'block';
                else if (filterType === 'product') filterProductSelect.style.display = 'block';
            });
        }

        window.editProduct = function (productId) {
            const productToEdit = products.find(p => p.id === productId);
            if (productToEdit) {
                document.getElementById('productId').value = productToEdit.id;
                document.getElementById('productCode').value = productToEdit.codigo || '';
                document.getElementById('productName').value = productToEdit.nome;
                document.getElementById('productQuantity').value = productToEdit.quantidade;
                document.getElementById('productLocation').value = productToEdit.localizacao || '';
                document.getElementById('productMin').value = productToEdit.minimo || 0;

                document.getElementById('addProductBtn').textContent = "Salvar Alterações";
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        };

        window.deleteProduct = function (productId) {
            if (confirm("Tem certeza que deseja excluir este produto?")) {
                db.collection('products').doc(productId).delete()
                    .then(() => {
                        console.log("Documento excluído com sucesso!");
                    })
                    .catch(error => {
                        console.error("Erro ao remover documento:", error);
                    });
            }
        };

        const productForm = document.getElementById('productForm');
        if (productForm) {
            productForm.addEventListener('submit', (event) => {
                event.preventDefault();
                const productId = document.getElementById('productId').value;
                const productCode = document.getElementById('productCode').value.trim();
                const productName = document.getElementById('productName').value.trim();
                const productQuantity = parseInt(document.getElementById('productQuantity').value) || 0;
                const productLocation = document.getElementById('productLocation').value.trim();
                const productMin = parseInt(document.getElementById('productMin').value) || 0;

                if (productId === '') {
                    const existingProduct = products.find(p => p.codigo && p.codigo.toLowerCase() === productCode.toLowerCase());

                    if (existingProduct) {
                        const novaQuantidade = existingProduct.quantidade + productQuantity;
                        db.collection('products').doc(existingProduct.id).update({
                            quantidade: novaQuantidade,
                            minimo: productMin > 0 ? productMin : existingProduct.minimo,
                            localizacao: productLocation || existingProduct.localizacao
                        }).then(() => {
                            formMessage.textContent = `✅ Entrada registrada! "${existingProduct.nome}" agora tem ${novaQuantidade} unidades.`;
                            formMessage.style.color = 'green';
                            productForm.reset();
                        }).catch(error => console.error("Erro:", error));
                    } else {
                        const productData = {
                            codigo: productCode,
                            nome: productName,
                            quantidade: productQuantity,
                            minimo: productMin,
                            localizacao: productLocation
                        };

                        db.collection('products').add(productData)
                            .then(() => {
                                formMessage.textContent = `✅ Produto "${productName}" adicionado ao estoque!`;
                                formMessage.style.color = 'green';
                                productForm.reset();
                            })
                            .catch(error => console.error("Erro:", error));
                    }
                } else {
                    const productData = {
                        codigo: productCode,
                        nome: productName,
                        quantidade: productQuantity,
                        minimo: productMin,
                        localizacao: productLocation
                    };

                    db.collection('products').doc(productId).update(productData)
                        .then(() => {
                            formMessage.textContent = `✅ Produto "${productName}" atualizado!`;
                            formMessage.style.color = 'green';
                            productForm.reset();
                            document.getElementById('productId').value = '';
                            document.getElementById('addProductBtn').textContent = "Adicionar Produto";
                        });
                }
            });
        }

        const withdrawalForm = document.getElementById('withdrawalForm');
        if (withdrawalForm) {
            withdrawalForm.addEventListener('submit', (event) => {
                event.preventDefault();

                const productId = document.getElementById('withdrawalProductId').value;
                const withdrawalQuantity = parseInt(document.getElementById('withdrawalQuantity').value);
                const withdrawalLocation = document.getElementById('withdrawalLocation').value;
                const withdrawalMessage = document.getElementById('withdrawalMessage');

                if (!productId) {
                    alert("Erro: Digite ou escaneie um código/produto válido.");
                    return;
                }

                const productToUpdate = products.find(p => p.id === productId);

                if (productToUpdate.quantidade >= withdrawalQuantity) {
                    const newQuantity = productToUpdate.quantidade - withdrawalQuantity;

                    db.collection('users').doc(auth.currentUser.uid).get().then(userDoc => {
                        let userName = userDoc.exists && userDoc.data().name ? userDoc.data().name : auth.currentUser.email;

                        db.collection('products').doc(productId).update({ quantidade: newQuantity }).then(() => {
                            const newHistoryItem = {
                                date: firebase.firestore.Timestamp.now(),
                                user: userName,
                                productName: `${productToUpdate.nome} (${productToUpdate.codigo})`,
                                quantity: withdrawalQuantity,
                                location: withdrawalLocation,
                                baixaErp: false
                            };

                            db.collection('history').add(newHistoryItem).then(() => {
                                alert("Retirada registrada com sucesso!");
                                withdrawalForm.reset();
                                withdrawalProductIdHidden.value = "";
                                displayProductName.textContent = "";
                                withdrawalMessage.textContent = '';
                            }).catch(error => console.error("Erro ao adicionar histórico:", error));
                        });
                    });
                } else {
                    withdrawalMessage.textContent = "Erro: Quantidade insuficiente no estoque!";
                    withdrawalMessage.style.color = 'red';
                }
            });
        }

        const userForm = document.getElementById('userForm');
        if (userForm) {
            const userPasswordToggle = document.getElementById('userPasswordToggle');
            const userPasswordInput = document.getElementById('userPassword');
            const confirmPasswordToggle = document.getElementById('confirmPasswordToggle');
            const confirmPasswordInput = document.getElementById('confirmPassword');
            const passwordMatchMessage = document.getElementById('passwordMatchMessage');
            const adminPasswordToggle = document.getElementById('adminPasswordToggle');
            const adminPasswordInput = document.getElementById('adminPassword');

            if (userPasswordToggle && userPasswordInput) {
                userPasswordToggle.addEventListener('click', () => {
                    const type = userPasswordInput.getAttribute('type') === 'password' ? 'text' : 'password';
                    userPasswordInput.setAttribute('type', type);
                    userPasswordToggle.textContent = type === 'password' ? 'visibility' : 'visibility_off';
                });
            }

            if (confirmPasswordToggle && confirmPasswordInput) {
                confirmPasswordToggle.addEventListener('click', () => {
                    const type = confirmPasswordInput.getAttribute('type') === 'password' ? 'text' : 'password';
                    confirmPasswordInput.setAttribute('type', type);
                    confirmPasswordToggle.textContent = type === 'password' ? 'visibility' : 'visibility_off';
                });
            }

            if (adminPasswordToggle && adminPasswordInput) {
                adminPasswordToggle.addEventListener('click', () => {
                    const type = adminPasswordInput.getAttribute('type') === 'password' ? 'text' : 'password';
                    adminPasswordInput.setAttribute('type', type);
                    adminPasswordToggle.textContent = type === 'password' ? 'visibility' : 'visibility_off';
                });
            }

            if (userPasswordInput && confirmPasswordInput && passwordMatchMessage) {
                userPasswordInput.addEventListener('input', checkPasswords);
                confirmPasswordInput.addEventListener('input', checkPasswords);

                function checkPasswords() {
                    if (userPasswordInput.value === '' || confirmPasswordInput.value === '') {
                        passwordMatchMessage.textContent = '';
                        return;
                    }
                    if (userPasswordInput.value === confirmPasswordInput.value) {
                        passwordMatchMessage.textContent = 'As senhas coincidem!';
                        passwordMatchMessage.style.color = 'green';
                    } else {
                        passwordMatchMessage.textContent = 'As senhas não coincidem.';
                        passwordMatchMessage.style.color = 'red';
                    }
                }
            }

            userForm.addEventListener('submit', (event) => {
                event.preventDefault();

                if (userPasswordInput.value !== confirmPasswordInput.value) {
                    alert('As senhas não coincidem. Por favor, verifique.');
                    return;
                }

                const userName = userForm['userName'].value;
                const userEmail = userForm['userEmail'].value;
                const userPassword = userForm['userPassword'].value;
                const userRole = userForm['userRole'].value;
                const adminPassword = document.getElementById('adminPassword').value;
                const adminUser = auth.currentUser;

                auth.createUserWithEmailAndPassword(userEmail, userPassword)
                    .then((userCredential) => {
                        const newUser = userCredential.user;

                        db.collection('users').doc(newUser.uid).set({ name: userName, email: userEmail, role: userRole })
                            .then(() => {
                                auth.signInWithEmailAndPassword(adminUser.email, adminPassword)
                                    .then(() => {
                                        alert(`Usuário ${userName} adicionado com sucesso! Nível de acesso: ${userRole}`);
                                        userForm.reset();
                                        passwordMatchMessage.textContent = '';
                                        document.getElementById('adminPassword').value = '';
                                    })
                                    .catch(error => {
                                        console.error("Erro ao reautenticar o administrador:", error);
                                        alert("Erro de autenticação. Por favor, faça login novamente.");
                                        auth.signOut();
                                    });
                            })
                            .catch(error => {
                                console.error("Erro ao adicionar usuário no Firestore:", error);
                                alert("Erro ao adicionar usuário no Firestore. Verifique o console.");
                                newUser.delete().catch(err => console.error("Erro ao remover usuário do Auth:", err));
                            });
                    })
                    .catch((error) => {
                        console.error("Erro ao criar usuário no Auth:", error);
                        alert(`Erro ao criar usuário: ${error.message}`);
                    });
            });
        }

        auth.onAuthStateChanged(user => {
            if (user) {
                db.collection('users').doc(user.uid).get()
                    .then(doc => {
                        currentUserRole = doc.exists ? doc.data().role : 'common';
                        setupUI(currentUserRole);
                        setupRealtimeListeners();
                    })
                    .catch(error => {
                        console.error("Erro ao buscar nível de acesso:", error);
                        auth.signOut();
                    });
            } else {
                window.location.href = 'index.html';
            }
        });

        window.showTab = function (tabId) {
            document.querySelectorAll('.tab-content').forEach(tab => tab.style.display = 'none');
            document.querySelectorAll('.tab-button').forEach(button => button.classList.remove('active'));

            const clickedTabContent = document.getElementById(tabId);
            const clickedTabButton = document.querySelector(`button[onclick="showTab('${tabId}')"]`);

            if (clickedTabContent) {
                clickedTabContent.style.display = 'block';
                if (clickedTabButton) {
                    clickedTabButton.classList.add('active');
                }

                clickedTabContent.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start'
                });
            }
        };

        const logoutButton = document.querySelector('.logout-button');
        if (logoutButton) {
            logoutButton.addEventListener('click', () => {
                auth.signOut().then(() => window.location.href = 'index.html').catch(error => console.error("Erro ao fazer logout:", error));
            });
        }
    }

    // --- Busca na tabela de Estoque Atual (Código/Barras ou Nome) ---
    const inventorySearchInput = document.getElementById('inventorySearch');

    if (inventorySearchInput) {
        inventorySearchInput.addEventListener('input', function (e) {
            const term = e.target.value.toLowerCase();
            const rows = document.querySelectorAll('#inventoryTableBody tr');

            rows.forEach(row => {
                const codeColumn = row.cells[0] ? row.cells[0].textContent.toLowerCase() : '';
                const nameColumn = row.cells[1] ? row.cells[1].textContent.toLowerCase() : '';

                if (codeColumn.includes(term) || nameColumn.includes(term)) {
                    row.style.display = "";
                } else if (!row.classList.contains('no-products')) {
                    row.style.display = "none";
                }
            });
        });
    }
});