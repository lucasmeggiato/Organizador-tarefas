// ===============================
// CONFIGURAÇÃO DO SUPABASE
// ===============================
// Cole aqui os dados do seu projeto Supabase.
// Use a chave publishable/anon. Nunca use service_role no front-end.

const SUPABASE_URL = 'https://vzxnztnubcoamfwmymjd.supabase.co';
const SUPABASE_KEY = 'sb_publishable_I18WKx0810atkQwDAjoK-g_VjE9vzti';

const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ===============================
// ESTADO DA APLICAÇÃO
// ===============================

let tarefas = [];
let filtroAtual = 'todas';
let termoBusca = '';
let idEditando = null;
let ultimoIdManipulado = null;
let ordenacaoAtual = 'recentes';
let dataFiltro = '';
let toastTimeout = null;

// ===============================
// ELEMENTOS DA TELA
// ===============================

const inputTarefa = document.getElementById('nova-tarefa');
const inputLocal = document.getElementById('local-tarefa');
const selectPrioridade = document.getElementById('prioridade-tarefa');
const inputBusca = document.getElementById('busca-tarefa');
const btnAdicionar = document.getElementById('btn-adicionar');
const btnLimparBusca = document.getElementById('btn-limpar-busca');
const listaTarefas = document.getElementById('lista-tarefas');
const botoesFiltro = document.querySelectorAll('.btn-filtro');
const relogio = document.getElementById('relogio-digital');
const toast = document.getElementById('toast');
const ordenarSelect = document.getElementById('ordenar-por');
const filtroData = document.getElementById('filtro-data');
const btnLimparData = document.getElementById('btn-limpar-data');
const contadorRegistros = document.getElementById('contador-registros');

// ===============================
// FUNÇÕES UTILITÁRIAS
// ===============================

function normalizarTexto(valor) {
    return String(valor || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

function protegerHTML(valor) {
    const div = document.createElement('div');
    div.textContent = valor || '';
    return div.innerHTML;
}

function mostrarNotificacao(mensagem, tipo = 'success') {
    clearTimeout(toastTimeout);

    toast.textContent = mensagem;
    toast.className = `toast show ${tipo}`;

    toastTimeout = setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

function atualizarRelogio() {
    const agora = new Date();

    // Compensação operacional de 3 minutos.
    agora.setMinutes(agora.getMinutes() - 3);

    relogio.textContent = agora.toLocaleTimeString('pt-BR');
}

function obterDataHoraAtual() {
    const data = new Date();

    // Compensação operacional de 3 minutos.
    data.setMinutes(data.getMinutes() - 3);

    return (
        data.toLocaleDateString('pt-BR') +
        ' ' +
        data.toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit'
        })
    );
}

function converterDataParaISO(dataBR) {
    if (!dataBR) return '';

    const partes = dataBR.split('/');
    if (partes.length !== 3) return '';

    const [dia, mes, ano] = partes;

    return `${ano}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
}

function obterPesoPrioridade(prioridade) {
    const prioridadeNormalizada = normalizarTexto(prioridade);

    if (prioridadeNormalizada === 'urgente' || prioridadeNormalizada === 'emergencia') {
        return 3;
    }

    if (prioridadeNormalizada === 'atencao') {
        return 2;
    }

    return 1;
}

function obterClassePrioridade(prioridade) {
    const prioridadeNormalizada = normalizarTexto(prioridade || 'Rotina');

    if (prioridadeNormalizada === 'atencao') {
        return 'atencao';
    }

    if (prioridadeNormalizada === 'urgente' || prioridadeNormalizada === 'emergencia') {
        return 'emergencia';
    }

    return 'rotina';
}

function limparFormulario() {
    inputTarefa.value = '';
    inputLocal.value = '';
    selectPrioridade.value = 'Rotina';
}

function resetarBotaoPrincipal() {
    btnAdicionar.textContent = 'REGISTRAR';
    btnAdicionar.style.backgroundColor = '';
    btnAdicionar.style.color = '';

    const btnCancelar = document.getElementById('btn-cancelar');

    if (btnCancelar) {
        btnCancelar.remove();
    }
}

// ===============================
// SUPABASE
// ===============================

async function carregarOcorrencias(exibirErro = true) {
    const { data, error } = await _supabase
        .from('ocorrencias')
        .select('*')
        .order('id', { ascending: false });

    if (error) {
        console.error(error);

        if (exibirErro) {
            mostrarNotificacao('Erro ao conectar com o banco de dados.', 'error');
        }

        return;
    }

    tarefas = data || [];
    renderizarTarefas();
}

function ativarTempoReal() {
    _supabase
        .channel('ocorrencias-tempo-real')
        .on(
            'postgres_changes',
            {
                event: '*',
                schema: 'public',
                table: 'ocorrencias'
            },
            () => {
                carregarOcorrencias(false);
            }
        )
        .subscribe((status) => {
            console.log('Supabase Realtime:', status);
        });
}

// ===============================
// ESTATÍSTICAS
// ===============================

function atualizarEstatisticas() {
    document.getElementById('stat-total').textContent = tarefas.length;

    document.getElementById('stat-alta').textContent = tarefas.filter(tarefa => {
        const prioridade = normalizarTexto(tarefa.prioridade);

        return (
            !tarefa.concluida &&
            (
                prioridade === 'urgente' ||
                prioridade === 'emergencia' ||
                prioridade === 'atencao'
            )
        );
    }).length;

    document.getElementById('stat-resolvidas').textContent =
        tarefas.filter(tarefa => tarefa.concluida).length;
}

// ===============================
// CRIAR / EDITAR
// ===============================

function cancelarEdicao() {
    idEditando = null;
    resetarBotaoPrincipal();
    limparFormulario();
}

function iniciarEdicao(id) {
    const tarefa = tarefas.find(item => item.id === id);

    if (!tarefa) return;

    inputTarefa.value = tarefa.texto || '';
    inputLocal.value = tarefa.local || '';
    selectPrioridade.value = tarefa.prioridade || 'Rotina';

    idEditando = id;

    btnAdicionar.textContent = 'ATUALIZAR';
    btnAdicionar.style.backgroundColor = '#eab308';
    btnAdicionar.style.color = '#000';

    if (!document.getElementById('btn-cancelar')) {
        const btnCancelar = document.createElement('button');

        btnCancelar.id = 'btn-cancelar';
        btnCancelar.textContent = 'CANCELAR';
        btnCancelar.style.backgroundColor = '#475569';
        btnCancelar.style.color = '#fff';
        btnCancelar.style.marginLeft = '10px';

        btnCancelar.addEventListener('click', cancelarEdicao);

        btnAdicionar.parentNode.insertBefore(btnCancelar, btnAdicionar.nextSibling);
    }

    window.scrollTo({
        top: 0,
        behavior: 'smooth'
    });

    inputTarefa.focus();
}

async function adicionarTarefa() {
    const texto = inputTarefa.value.trim();
    const local = inputLocal.value.trim();
    const prioridade = selectPrioridade.value;

    if (!texto) {
        mostrarNotificacao('ERRO: Preencha a descrição da ocorrência.', 'error');
        inputTarefa.focus();
        return;
    }

    btnAdicionar.disabled = true;

    try {
        if (idEditando !== null) {
            const { error } = await _supabase
                .from('ocorrencias')
                .update({
                    texto: texto,
                    local: local,
                    prioridade: prioridade
                })
                .eq('id', idEditando);

            if (error) {
                throw error;
            }

            ultimoIdManipulado = idEditando;
            idEditando = null;

            mostrarNotificacao('Registro atualizado com sucesso!', 'success');
            resetarBotaoPrincipal();
        } else {
            const novaTarefa = {
                codigo: 'REG-' + Math.floor(Math.random() * 9000 + 1000),
                texto: texto,
                local: local,
                prioridade: prioridade,
                concluida: false,
                datacriacao: obterDataHoraAtual()
            };

            const { data, error } = await _supabase
                .from('ocorrencias')
                .insert([novaTarefa])
                .select('id')
                .single();

            if (error) {
                throw error;
            }

            if (data && data.id) {
                ultimoIdManipulado = data.id;
            }

            mostrarNotificacao('Registro gravado na nuvem com sucesso.', 'success');
        }

        limparFormulario();
        await carregarOcorrencias(false);
    } catch (error) {
        console.error(error);
        mostrarNotificacao('Erro ao salvar no Supabase.', 'error');
    } finally {
        btnAdicionar.disabled = false;
    }
}

// ===============================
// STATUS / EXCLUSÃO
// ===============================

async function alternarStatus(id, statusAtual) {
    const acao = statusAtual ? 'reabrir' : 'concluir';

    if (!confirm(`Deseja realmente ${acao} este registro?`)) {
        return;
    }

    try {
        const { error } = await _supabase
            .from('ocorrencias')
            .update({
                concluida: !statusAtual
            })
            .eq('id', id);

        if (error) {
            throw error;
        }

        mostrarNotificacao(
            statusAtual ? 'Registro reaberto com sucesso.' : 'Registro finalizado com sucesso.',
            'success'
        );

        await carregarOcorrencias(false);
    } catch (error) {
        console.error(error);
        mostrarNotificacao('Erro ao atualizar status.', 'error');
    }
}

async function excluirTarefa(id) {
    const confirmar = confirm(
        'Atenção: excluir um registro de segurança não é recomendado. Deseja prosseguir?'
    );

    if (!confirmar) {
        return;
    }

    const itemLi = document.querySelector(`li[data-id="${id}"]`);

    try {
        if (itemLi) {
            itemLi.classList.add('removendo');
            await new Promise(resolve => setTimeout(resolve, 300));
        }

        const { error } = await _supabase
            .from('ocorrencias')
            .delete()
            .eq('id', id);

        if (error) {
            throw error;
        }

        mostrarNotificacao('Registro excluído da nuvem.', 'success');
        await carregarOcorrencias(false);
    } catch (error) {
        console.error(error);

        if (itemLi) {
            itemLi.classList.remove('removendo');
        }

        mostrarNotificacao('Erro ao excluir registro.', 'error');
    }
}

// ===============================
// FILTROS / ORDENAÇÃO
// ===============================

function ordenarTarefas(lista) {
    const copia = [...lista];

    switch (ordenacaoAtual) {
        case 'prioridade-alta':
            return copia.sort((a, b) => {
                const diferenca = obterPesoPrioridade(b.prioridade) - obterPesoPrioridade(a.prioridade);
                return diferenca || Number(b.id || 0) - Number(a.id || 0);
            });

        case 'prioridade-baixa':
            return copia.sort((a, b) => {
                const diferenca = obterPesoPrioridade(a.prioridade) - obterPesoPrioridade(b.prioridade);
                return diferenca || Number(b.id || 0) - Number(a.id || 0);
            });

        case 'recentes':
        default:
            return copia.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
}

function aplicarFiltroAbas(botao) {
    botoesFiltro.forEach(item => item.classList.remove('ativo'));

    botao.classList.add('ativo');
    filtroAtual = botao.getAttribute('data-filtro');

    renderizarTarefas();
}

function obterTarefasFiltradas() {
    let filtradas = tarefas.filter(tarefa => {
        if (filtroAtual === 'pendentes') {
            return !tarefa.concluida;
        }

        if (filtroAtual === 'concluidas') {
            return tarefa.concluida;
        }

        return true;
    });

    if (dataFiltro) {
        filtradas = filtradas.filter(tarefa => {
            if (!tarefa.datacriacao) {
                return false;
            }

            const dataRegistro = tarefa.datacriacao.split(' ')[0];
            const dataISO = converterDataParaISO(dataRegistro);

            return dataISO === dataFiltro;
        });
    }

    if (termoBusca.trim()) {
        const busca = normalizarTexto(termoBusca);

        filtradas = filtradas.filter(tarefa => {
            const textoBusca = normalizarTexto(`
                ${tarefa.texto || ''}
                ${tarefa.codigo || ''}
                ${tarefa.local || ''}
                ${tarefa.prioridade || ''}
            `);

            return textoBusca.includes(busca);
        });
    }

    return ordenarTarefas(filtradas);
}

// ===============================
// RENDERIZAÇÃO
// ===============================

function renderizarTarefas() {
    listaTarefas.innerHTML = '';

    const filtradas = obterTarefasFiltradas();

    const totalGeral = tarefas.length;
    const totalFiltradas = filtradas.length;

    contadorRegistros.textContent =
        totalFiltradas < totalGeral
            ? `Mostrando ${totalFiltradas} de ${totalGeral} registros`
            : `Total: ${totalGeral} registros`;

    if (filtradas.length === 0) {
        listaTarefas.innerHTML = `
            <p style="text-align:center; color:#64748b; margin-top:20px; font-family:monospace;">
                Nenhum registro encontrado no log.
            </p>
        `;

        atualizarEstatisticas();
        return;
    }

    if (ordenacaoAtual === 'recentes' && !dataFiltro) {
        const grupos = {};

        filtradas.forEach(tarefa => {
            const data = (tarefa.datacriacao || 'Sem data').split(' ')[0];

            if (!grupos[data]) {
                grupos[data] = [];
            }

            grupos[data].push(tarefa);
        });

        Object.keys(grupos).forEach(data => {
            const grupoDiv = document.createElement('div');
            grupoDiv.className = 'grupo-data';

            const cabecalho = document.createElement('div');
            cabecalho.className = 'cabecalho-data';
            cabecalho.textContent = data;

            grupoDiv.appendChild(cabecalho);

            grupos[data].forEach(tarefa => {
                grupoDiv.appendChild(criarItemTarefa(tarefa));
            });

            listaTarefas.appendChild(grupoDiv);
        });
    } else {
        filtradas.forEach(tarefa => {
            listaTarefas.appendChild(criarItemTarefa(tarefa));
        });
    }

    atualizarEstatisticas();
}

function criarItemTarefa(tarefa) {
    const li = document.createElement('li');

    li.setAttribute('data-id', tarefa.id);

    if (tarefa.concluida) {
        li.classList.add('concluida');
    }

    const prioridadeClasse = obterClassePrioridade(tarefa.prioridade);

    if (prioridadeClasse === 'rotina') {
        li.classList.add('prioridade-rotina');
    } else if (prioridadeClasse === 'atencao') {
        li.classList.add('prioridade-atencao');
    } else if (prioridadeClasse === 'emergencia') {
        li.classList.add('prioridade-urgente');

        if (!tarefa.concluida) {
            li.classList.add('emergencia');
        }
    }

    if (ultimoIdManipulado === tarefa.id) {
        li.classList.add('destaque-temporario');

        setTimeout(() => {
            li.classList.remove('destaque-temporario');
        }, 1800);

        ultimoIdManipulado = null;
    }

    const textoSeguro = protegerHTML(tarefa.texto);
    const localSeguro = protegerHTML(tarefa.local);
    const codigoSeguro = protegerHTML(tarefa.codigo);
    const dataSeguro = protegerHTML(tarefa.datacriacao);
    const prioridadeTexto = protegerHTML(tarefa.prioridade || 'Rotina');

    li.innerHTML = `
        <div class="info-tarefa">
            <div class="cabecalho-registro">
                <span>${dataSeguro}</span>
                <span>|</span>
                <span>${codigoSeguro}</span>
            </div>

            <span class="texto-tarefa">${textoSeguro}</span>

            <div class="badges">
                <span class="badge bg-${prioridadeClasse}">${prioridadeTexto}</span>
                ${
                    localSeguro
                        ? `<span class="badge bg-local">📍 ${localSeguro}</span>`
                        : ''
                }
            </div>
        </div>

        <div class="acoes">
            <button class="btn-editar" title="Editar Ocorrência">✏️</button>
            <button class="btn-concluir" title="Alterar Status">
                ${tarefa.concluida ? 'REABRIR' : 'RESOLVIDO'}
            </button>
            <button class="btn-excluir" title="Excluir Registro">X</button>
        </div>
    `;

    li.querySelector('.btn-editar').addEventListener('click', () => {
        iniciarEdicao(tarefa.id);
    });

    li.querySelector('.btn-concluir').addEventListener('click', () => {
        alternarStatus(tarefa.id, tarefa.concluida);
    });

    li.querySelector('.btn-excluir').addEventListener('click', () => {
        excluirTarefa(tarefa.id);
    });

    return li;
}

// ===============================
// EVENTOS
// ===============================

btnAdicionar.addEventListener('click', adicionarTarefa);

inputTarefa.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
        adicionarTarefa();
    }
});

inputBusca.addEventListener('input', event => {
    termoBusca = event.target.value;
    btnLimparBusca.style.display = termoBusca ? 'inline-block' : 'none';
    renderizarTarefas();
});

btnLimparBusca.addEventListener('click', () => {
    inputBusca.value = '';
    termoBusca = '';
    btnLimparBusca.style.display = 'none';
    renderizarTarefas();
});

botoesFiltro.forEach(botao => {
    botao.addEventListener('click', () => aplicarFiltroAbas(botao));
});

ordenarSelect.addEventListener('change', event => {
    ordenacaoAtual = event.target.value;
    renderizarTarefas();
});

filtroData.addEventListener('change', event => {
    dataFiltro = event.target.value;
    btnLimparData.style.display = dataFiltro ? 'inline-block' : 'none';
    renderizarTarefas();
});

btnLimparData.addEventListener('click', () => {
    filtroData.value = '';
    dataFiltro = '';
    btnLimparData.style.display = 'none';
    renderizarTarefas();
});

document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
        if (idEditando !== null) {
            cancelarEdicao();
        } else {
            limparFormulario();

            inputBusca.value = '';
            termoBusca = '';
            btnLimparBusca.style.display = 'none';

            filtroData.value = '';
            dataFiltro = '';
            btnLimparData.style.display = 'none';

            renderizarTarefas();
        }
    }

    if (event.ctrlKey && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        inputTarefa.focus();
    }
});

// ===============================
// INICIALIZAÇÃO
// ===============================

atualizarRelogio();
setInterval(atualizarRelogio, 1000);

carregarOcorrencias();
ativarTempoReal();