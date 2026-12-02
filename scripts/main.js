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
                targetInput.value = decodedText.trim();
                targetInput.dispatchEvent(new Event('input'));
            }

            pararLeitor();

            // Joga o foco direto para a quantidade após escanear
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

            // 1º Verifica se o item já existe no estoque local (para facilitar entrada de estoque)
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

            // 2º Consulta no Banco Oficial (Elétrica App - coleção 'produtos')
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

            // Se usar leitor USB (pistola), intercepta o Enter, busca imediatamente e pula para Quantidade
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

            // 1º Busca exata pelo Código / Código de Barras
            let found = products.find(p => p.codigo && p.codigo.toLowerCase() === term);

            // 2º Busca exata pelo Nome
            if (!found) {
                found = products.find(p => p.nome && p.nome.toLowerCase() === term);
            }

            // 3º Busca parcial pelo Nome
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
            const userTabButton = document.querySelector('button[onclick="showTab(\'users\')"]');
            const historyTabButton = document.querySelector('button[onclick="showTab(\'history\')"]');
            const productForm = document.querySelector('#productForm');
            const colum_action = document.querySelector('#colum_action');

            if (role === 'common') {
                if (withdrawalTabButton) withdrawalTabButton.style.display = 'none';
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
        }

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
                historyTableBody.innerHTML = `<tr><td colspan="5" class="no-products">Nenhuma movimentação registrada.</td></tr>`;
                return;
            }
            dataToRender.forEach(item => {
                const row = document.createElement('tr');
                const formattedDate = (item.date && typeof item.date.toDate === 'function')
                    ? item.date.toDate().toLocaleString()
                    : 'Erro de Data';
                row.innerHTML = `<td>${formattedDate}</td><td>${item.user}</td><td>${item.productName}</td><td>${item.quantity}</td><td>${item.location}</td>`;
                historyTableBody.appendChild(row);
            });
        }

        async function fetchAndRenderHistory(appliedFilters = {}) {
            let historyQuery = db.collection('history').orderBy('date', 'desc');
            try {
                const snapshot = await historyQuery.get();
                let filteredHistory = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

                if (appliedFilters.type === 'day' && appliedFilters.value) {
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
                    // Verifica se o código já existe no estoque local para dar entrada somando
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
                                location: withdrawalLocation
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