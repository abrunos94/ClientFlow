/**
 * ClientFlow - Script Principal (Landing Page)
 * Focado em Performance, UX e Integração com Supabase
 */

/* ==========================================================================
   1. CONFIGURAÇÕES E VARIÁVEIS GLOBAIS
   ========================================================================== */

// REMOVA o "/rest/v1/" do final da URL
const SUPABASE_URL = "https://qposfoxkszlxdmcrabbx.supabase.co";

// A KEY permanece a mesma
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFwb3Nmb3hrc3pseGRtY3JhYmJ4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2MTU0OTYsImV4cCI6MjA5NDE5MTQ5Nn0.OfGnMWsiiQDQ95XCOEcwPKPgF-YOLIai1ICZuWu2YqY";

// O cliente agora montará a URL corretamente
const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Elementos do DOM
const formulario = document.getElementById("form-agendamento");
const campoData = document.getElementById("data");
const campoTelefone = document.getElementById("telefone");
const selectServico = document.getElementById("servico");
const secaoForm = document.getElementById("agendamento");
const gridHorarios = document.getElementById("grid-horarios");
const containerHorarios = document.getElementById("container-horarios");
const inputHorarioFinal = document.getElementById("horario-final");

// Variáveis de Estado (Cache para Performance)
let servicosCache = [];

/* ==========================================================================
   2. RENDERIZAÇÃO E CACHE RESILIENTE DE SERVIÇOS (SWR + FALLBACK)
   ========================================================================== */

// 1. O Para-quedas: Os serviços essenciais e seus preços padrão caso não tenha internet nem cache
const SERVICOS_DE_EMERGENCIA = [
    { nome: "Corte Masculino", preco: 40 },
    { nome: "Barba", preco: 30 },
    { nome: "Corte + Barba", preco: 60 }
];

async function renderizarServicosNaHome() {
    const container = document.getElementById("container-servicos-cliente");
    if (!container) return;

    let temDadosNaTela = false;

    // 2. TENTA O CACHE PRIMEIRO (Velocidade máxima para quem já visitou)
    const cacheLocal = localStorage.getItem("clientflow_servicos_cache");
    if (cacheLocal) {
        servicosCache = JSON.parse(cacheLocal); // Atualiza a variável global do form
        desenharCardsServicos(container, servicosCache);
        atualizarSelectFormularioCliente(servicosCache);
        temDadosNaTela = true;
    }

    try {
        // 3. A BUSCA CONTROLADA: Supabase vs Cronômetro de 4 segundos
        const buscaSupabase = _supabase.from('servicos').select('*').order('nome');
        const cronometro = new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Timeout de rede: Internet muito lenta")), 4000)
        );

        const { data: srvs, error } = await Promise.race([buscaSupabase, cronometro]);

        if (error) throw error;

        if (srvs && srvs.length > 0) {
            servicosCache = srvs; // Atualiza a variável global do form
            desenharCardsServicos(container, servicosCache);
            atualizarSelectFormularioCliente(servicosCache);
            // Salva no celular do cliente para a próxima visita
            localStorage.setItem("clientflow_servicos_cache", JSON.stringify(srvs));
        } else {
            throw new Error("Tabela vazia no banco"); // Força o catch para usar o fallback
        }

    } catch (erro) {
        console.warn("Falha ao buscar serviços atualizados. Acionando resiliência:", erro.message);

        // 4. O PARA-QUEDAS: Só entra se falhar e não houver cache na tela
        if (!temDadosNaTela) {
            console.log("Modo Offline: Injetando cardápio de emergência.");
            servicosCache = SERVICOS_DE_EMERGENCIA; // Atualiza a variável global
            desenharCardsServicos(container, servicosCache);
            atualizarSelectFormularioCliente(servicosCache);
        }
    }
}

// Função auxiliar para desenhar a vitrine de serviços
function desenharCardsServicos(container, listaServicos) {
    container.innerHTML = listaServicos.map(servico => `
        <div class="card">
            <h3>${servico.nome}</h3>
            <p class="preco">R$ ${servico.preco}</p>
            <button class="btn-card btn-agendar" onclick="selecionarServicoEIrParaForm('${servico.nome}')">
                Agendar
            </button>
        </div>
    `).join("");
}

// Atualiza o <select> do formulário final
function atualizarSelectFormularioCliente(servicos) {
    if (selectServico) {
        selectServico.innerHTML = '<option value="">Selecione um serviço</option>' +
            servicos.map(s => `<option value="${s.nome}">${s.nome}</option>`).join("");
    }
}

window.selecionarServicoEIrParaForm = function (nomeServico) {
    if (selectServico) {
        selectServico.value = nomeServico;
        if (secaoForm) secaoForm.scrollIntoView({ behavior: 'smooth' });
    }
};

/* ==========================================================================
   3. MÁSCARAS E VALIDAÇÕES (UI/UX)
   ========================================================================== */
if (campoData) {
    campoData.min = new Date().toLocaleDateString('en-CA'); // Define min como hoje
}

if (campoTelefone) {
    campoTelefone.addEventListener("input", (e) => {
        let value = e.target.value.replace(/\D/g, "");
        if (value.length > 11) value = value.slice(0, 11);

        if (value.length > 10) value = value.replace(/^(\d{2})(\d{5})(\d{4}).*/, "($1) $2-$3");
        else if (value.length > 6) value = value.replace(/^(\d{2})(\d{4})(\d{0,4}).*/, "($1) $2-$3");
        else if (value.length > 2) value = value.replace(/^(\d{2})(\d{0,5})/, "($1) $2");
        else value = value.replace(/^(\d*)/, "($1");

        e.target.value = value;
    });
}

/* ==========================================================================
   4. LÓGICA DE HORÁRIOS (SLOTS) - ATUALIZADO V1.10 (DIAS ESPECIAIS)
   ========================================================================== */
const labelHorarios = document.getElementById("label-horarios");
const avisoDiaEspecialSite = document.getElementById("aviso-dia-especial-site");

function escaparHtmlSite(texto = "") {
    return String(texto)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function definirEstadoBotaoConfirmar(habilitado) {
    if (!formulario) return;
    const btn = formulario.querySelector('button[type="submit"]');
    if (btn) btn.disabled = !habilitado;
}

function exibirBannerExcecao({ classe, iconeHtml, titulo, motivo = "", texto }) {
    if (labelHorarios) labelHorarios.style.display = "none";
    if (avisoDiaEspecialSite) {
        avisoDiaEspecialSite.style.display = "none";
        avisoDiaEspecialSite.innerHTML = "";
    }

    gridHorarios.style.display = "block";
    gridHorarios.innerHTML = `
        <div class="banner-excecao-site ${classe}">
            <div class="banner-excecao-icone">${iconeHtml}</div>
            <h4 class="banner-excecao-titulo">${titulo}</h4>
            ${motivo ? `<span class="banner-excecao-motivo">${escaparHtmlSite(motivo)}</span>` : ""}
            <p class="banner-excecao-texto">${texto}</p>
        </div>
    `;

    if (inputHorarioFinal) inputHorarioFinal.value = "";
    definirEstadoBotaoConfirmar(false);
}

if (campoData) {
    campoData.addEventListener("change", function () {
        if (!this.value) return;
        gerarSlots(this.value);
    });
}

function somarMinutos(hora, minutos) {
    let [h, m] = hora.split(":").map(Number);
    m += parseInt(minutos);
    if (m >= 60) { h += Math.floor(m / 60); m = m % 60; }
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

async function gerarSlots(dataEscolhida) {
    // Limpa seleção anterior para impedir envio de horário antigo ao trocar a data
    if (inputHorarioFinal) inputHorarioFinal.value = "";
    if (avisoDiaEspecialSite) {
        avisoDiaEspecialSite.style.display = "none";
        avisoDiaEspecialSite.innerHTML = "";
    }
    if (labelHorarios) labelHorarios.style.display = "block";

    gridHorarios.style.display = "block";
    gridHorarios.innerHTML = "<p style='color: var(--cor-subtexto);'>Buscando horários...</p>";
    containerHorarios.style.display = "block";

    try {
        // 1. Consulta em paralelo: configuração semanal, exceção da data e agendamentos ocupados
        const [
            { data: config, error: errCfg },
            { data: excecaoDia, error: errExc },
            { data: agendamentosMarcados, error: errAg },
        ] = await Promise.all([
            _supabase
                .from("configuracoes")
                .select("horarios_semana, duracao_atendimento")
                .eq("id", 1)
                .single(),
            _supabase
                .from("excecoes_expediente")
                .select("*")
                .eq("data", dataEscolhida)
                .maybeSingle(),
            _supabase
                .from("agendamentos")
                .select("horario")
                .eq("data", dataEscolhida)
                .neq("status", "cancelado"),
        ]);

        if (errCfg) throw errCfg;
        if (errExc) console.warn("Aviso ao consultar exceções:", errExc.message);
        if (errAg) throw errAg;

        const horariosSemana = config?.horarios_semana || {};
        const duracaoAtendimento = parseInt(config?.duracao_atendimento) || 30;

        // 2. REGRA DE PRECEDÊNCIA V1.10: Dia Especial sobrescreve o Expediente Semanal
        let turnosDoDia = [];

        if (excecaoDia) {
            if (excecaoDia.tipo === "fechado") {
                const mensagemFechado = excecaoDia.aviso_site?.trim()
                    ? escaparHtmlSite(excecaoDia.aviso_site.trim())
                    : "A barbearia estará fechada nesta data. Por favor, escolha outro dia para agendar seu corte.";

                exibirBannerExcecao({
                    classe: "fechado",
                    iconeHtml: '<i class="fas fa-ban"></i>',
                    titulo: "Barbearia Fechada",
                    motivo: excecaoDia.motivo,
                    texto: mensagemFechado,
                });
                return;
            }

            if (excecaoDia.tipo === "ordem_chegada") {
                const mensagemOrdem = excecaoDia.aviso_site?.trim()
                    ? escaparHtmlSite(excecaoDia.aviso_site.trim())
                    : 'Neste dia, o atendimento será realizado exclusivamente por <strong style="color: var(--cor-primaria);">Ordem de Chegada</strong>.<br>Passe na barbearia e garanta seu corte!';

                exibirBannerExcecao({
                    classe: "ordem_chegada",
                    iconeHtml: '<i class="fas fa-bolt"></i>',
                    titulo: "Atendimento por Ordem de Chegada",
                    motivo: excecaoDia.motivo,
                    texto: mensagemOrdem,
                });
                return;
            }

            if (excecaoDia.tipo === "horario_especial") {
                turnosDoDia = Array.isArray(excecaoDia.turnos) ? excecaoDia.turnos : [];

                if (avisoDiaEspecialSite) {
                    const resumoTurnos = turnosDoDia
                        .map((t) => `${t.inicio} às ${t.fim}`)
                        .join(" | ");
                    const detalheAviso = excecaoDia.aviso_site?.trim()
                        ? escaparHtmlSite(excecaoDia.aviso_site.trim())
                        : `Funcionamento diferenciado neste dia (${resumoTurnos}).`;

                    avisoDiaEspecialSite.innerHTML = `
                        <div class="banner-excecao-inline">
                            <i class="fas fa-clock"></i>
                            <div>
                                <strong>Horário Especial — ${escaparHtmlSite(excecaoDia.motivo)}</strong>
                                <span>${detalheAviso}</span>
                            </div>
                        </div>
                    `;
                    avisoDiaEspecialSite.style.display = "block";
                }
            }
        } else {
            // Fluxo padrão semanal quando não há exceção cadastrada
            const diaSemana = new Date(dataEscolhida + "T00:00:00").getDay();
            const infoDia = horariosSemana[diaSemana];

            if (infoDia && infoDia.ordemChegada === true) {
                exibirBannerExcecao({
                    classe: "ordem_chegada",
                    iconeHtml: '<i class="fas fa-bolt"></i>',
                    titulo: "Atendimento por Ordem de Chegada",
                    texto: 'Neste dia, o atendimento será realizado exclusivamente por <strong style="color: var(--cor-primaria);">Ordem de Chegada</strong>.<br>Passe na barbearia e garanta seu corte!',
                });
                return;
            }

            turnosDoDia = Array.isArray(infoDia) ? infoDia : (infoDia?.turnos || []);
        }

        // 3. Caso o dia não tenha turnos ativos, bloqueia o agendamento
        gridHorarios.style.display = "grid";

        if (!turnosDoDia || turnosDoDia.length === 0) {
            gridHorarios.innerHTML = "<p style='grid-column: 1/-1; color: var(--cor-primaria);'>Não funcionamos neste dia.</p>";
            definirEstadoBotaoConfirmar(false);
            return;
        }

        // 4. Geração dos slots livres
        gridHorarios.innerHTML = "";
        const agora = new Date();
        const hojeDataLocal = agora.toLocaleDateString("en-CA");
        const hojeHoraLocal =
            agora.getHours().toString().padStart(2, "0") +
            ":" +
            agora.getMinutes().toString().padStart(2, "0");

        let slotsGerados = 0;

        turnosDoDia.forEach((turno) => {
            let horaLoop = turno.inicio;

            while (horaLoop < turno.fim) {
                const isOcupado = agendamentosMarcados?.some((a) => a.horario.substring(0, 5) === horaLoop);
                const isPassado = dataEscolhida === hojeDataLocal && horaLoop <= hojeHoraLocal;

                if (!isOcupado && !isPassado) {
                    const slot = document.createElement("div");
                    slot.className = "slot";
                    slot.innerText = horaLoop;
                    slot.onclick = function () {
                        document.querySelectorAll(".slot").forEach((s) => s.classList.remove("selecionado"));
                        this.classList.add("selecionado");
                        inputHorarioFinal.value = `${dataEscolhida}|${this.innerText.trim()}`;
                    };
                    gridHorarios.appendChild(slot);
                    slotsGerados++;
                }
                horaLoop = somarMinutos(horaLoop, duracaoAtendimento);
            }
        });

        if (slotsGerados === 0) {
            gridHorarios.innerHTML = "<p style='grid-column: 1/-1;'>Sem horários disponíveis para este dia.</p>";
            definirEstadoBotaoConfirmar(false);
        } else {
            definirEstadoBotaoConfirmar(true);
        }
    } catch (erro) {
        console.error("Erro ao gerar horários:", erro);
        gridHorarios.style.display = "block";
        gridHorarios.innerHTML = "<p style='color: var(--cor-erro);'>Não foi possível carregar os horários. Tente novamente.</p>";
        definirEstadoBotaoConfirmar(false);
    }
}

/* ==========================================================================
   5. ENVIO DE AGENDAMENTO E TRANSIÇÃO UX (WHATSAPP) - V1.10
   ========================================================================== */
if (formulario) {
    formulario.addEventListener("submit", async (e) => {
        e.preventDefault();

        if (!inputHorarioFinal.value) {
            alert("Por favor, selecione um horário disponível!");
            return;
        }

        const botaoSubmit = formulario.querySelector('button[type="submit"]');
        const textoOriginal = botaoSubmit.innerText;
        botaoSubmit.disabled = true;
        botaoSubmit.innerText = "Verificando disponibilidade...";

        const [dataS, horaS] = inputHorarioFinal.value.split("|");
        const nomeCliente = document.getElementById("nome").value;

        try {
            // 0. Trava de segurança em tempo real contra alterações feitas enquanto o site estava aberto
            const { data: excecaoAtual } = await _supabase
                .from("excecoes_expediente")
                .select("*")
                .eq("data", dataS)
                .maybeSingle();

            if (excecaoAtual) {
                if (excecaoAtual.tipo === "fechado" || excecaoAtual.tipo === "ordem_chegada") {
                    alert(
                        excecaoAtual.tipo === "fechado"
                            ? `A barbearia foi marcada como fechada nesta data (${excecaoAtual.motivo}). Escolha outro dia.`
                            : `Esta data (${excecaoAtual.motivo}) está com atendimento exclusivo por Ordem de Chegada.`
                    );
                    botaoSubmit.innerText = textoOriginal;
                    await gerarSlots(dataS);
                    return;
                }

                if (excecaoAtual.tipo === "horario_especial") {
                    const turnosValidos = Array.isArray(excecaoAtual.turnos) ? excecaoAtual.turnos : [];
                    const dentroDoTurno = turnosValidos.some((t) => horaS >= t.inicio && horaS < t.fim);
                    if (!dentroDoTurno) {
                        alert("O horário de funcionamento desta data foi atualizado. Escolha um dos novos horários disponíveis.");
                        botaoSubmit.innerText = textoOriginal;
                        await gerarSlots(dataS);
                        return;
                    }
                }
            }

            botaoSubmit.innerText = "Salvando...";

            const servicoSelecionado = servicosCache.find((s) => s.nome === selectServico.value);
            const precoReal = servicoSelecionado ? servicoSelecionado.preco : 0;

            const novoAgendamento = {
                cliente_nome: nomeCliente,
                telefone: campoTelefone.value,
                servico: selectServico.value,
                data: dataS,
                horario: horaS,
                status: "Pendente",
                valor: precoReal,
            };

            // 1. Salva no banco
            const { error } = await _supabase.from("agendamentos").insert([novoAgendamento]);
            if (error) throw error;

            // 2. Busca número do barbeiro
            const { data: infoB } = await _supabase
                .from("dados_barbearia")
                .select("whatsapp")
                .eq("id", 1)
                .maybeSingle();

            if (infoB && infoB.whatsapp) {
                let numeroBarbeiro = infoB.whatsapp.replace(/\D/g, "");
                if (numeroBarbeiro.startsWith("55") && numeroBarbeiro.length > 11) {
                    numeroBarbeiro = numeroBarbeiro.substring(2);
                }

                const dataFormatada = dataS.split("-").reverse().join("/");
                const textoWhatsApp = `Olá! Acabei de fazer um agendamento pelo site. ✂️\n\n👤 *Nome:* ${nomeCliente}\n💈 *Serviço:* ${novoAgendamento.servico}\n📅 *Data:* ${dataFormatada}\n⏰ *Horário:* ${horaS}h\n\nAguardo as instruções para confirmar meu horário!`;
                const linkWhatsApp = `https://wa.me/55${numeroBarbeiro}?text=${encodeURIComponent(textoWhatsApp)}`;

                // 3. UX de Sucesso (Transição Suave)
                formulario.innerHTML = `
                    <div style="text-align: center; padding: 20px; animation: fadeIn 0.5s ease-in-out;">
                        <i class="fas fa-check-circle" style="font-size: 4rem; color: #25D366; margin-bottom: 15px;"></i>
                        <h3 style="color: var(--cor-texto); margin-bottom: 10px;">Seu horário foi reservado com sucesso, ${escaparHtmlSite(nomeCliente)}!</h3>
                        <p style="color: var(--cor-subtexto); margin-bottom: 25px; font-size: 1.1rem;">
                            Se desejar, envie uma mensagem ao barbeiro pelo WhatsApp para informar algum detalhe sobre o atendimento ou tirar dúvidas.
                        </p>
                        <a href="${linkWhatsApp}" target="_blank" style="background-color: #25D366; color: white; padding: 15px 30px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-flex; align-items: center; gap: 10px; font-size: 1.1rem; box-shadow: 0 4px 6px rgba(37, 211, 102, 0.3);">
                            <i class="fab fa-whatsapp" style="font-size: 1.3rem;"></i> Finalizar no WhatsApp
                        </a>
                    </div>
                `;
                containerHorarios.style.display = "none";
            }
        } catch (erro) {
            alert("Erro ao salvar: " + erro.message);
            botaoSubmit.disabled = false;
            botaoSubmit.innerText = textoOriginal;
        }
    });
}


/* ==========================================================================
   6. CARREGAMENTO DINÂMICO DE CONTEÚDO (CMS)
   ========================================================================== */
async function carregarConteudoPersonalizado() {
    const { data: textos } = await _supabase.from('configuracoes1').select('*').eq('id', 1).maybeSingle();
    const { data: midias } = await _supabase.from('vitrine_midias').select('*').eq('id', 1).maybeSingle();
    const { data: infoB } = await _supabase.from('dados_barbearia').select('*').eq('id', 1).maybeSingle();

    // Textos e Endereço
    if (textos) {
        if (textos.hero_titulo) document.querySelector(".hero-content h1").innerText = textos.hero_titulo;
        if (textos.sobre_texto) document.querySelector(".texto-sobre p").innerText = textos.sobre_texto;

        const footerInfo = document.querySelector(".info-contato");
        if (footerInfo && textos.end_rua) {
            const ps = footerInfo.querySelectorAll("p");
            if (ps.length >= 3) {
                ps[0].innerText = `${textos.end_rua}, ${textos.end_numero} - ${textos.end_cidade}, ${textos.end_estado}`;
                ps[1].innerText = `CEP: ${textos.end_cep}`;

                let telefoneExibicao = textos.end_tel || "Não informado";
                if (infoB && infoB.whatsapp) {
                    let v = infoB.whatsapp.replace(/\D/g, "");
                    if (v.startsWith("55") && v.length > 11) v = v.substring(2);

                    if (v.length === 11) telefoneExibicao = `(${v.substring(0, 2)}) ${v.substring(2, 7)}-${v.substring(7)}`;
                    else if (v.length === 10) telefoneExibicao = `(${v.substring(0, 2)}) ${v.substring(2, 6)}-${v.substring(6)}`;
                    else telefoneExibicao = infoB.whatsapp;
                }
                ps[2].innerText = `Telefone: ${telefoneExibicao}`;
            }
        }

        if (textos.mapa_iframe) {
            const containerMapa = document.querySelector(".mapa-container");
            if (containerMapa) containerMapa.innerHTML = textos.mapa_iframe;
        }
    }

    // Imagens, Galeria e Produtos
    if (midias) {
        if (midias.url_hero) {
            const pictureHero = document.querySelector(".imagem-hero picture");
            if (pictureHero) {
                pictureHero.querySelectorAll("source").forEach(s => s.remove());
                const img = pictureHero.querySelector("img");
                if (img) img.src = midias.url_hero;
            }
        }

        if (midias.url_sobre) {
            const containerSobre = document.querySelector(".imagem-sobre picture");
            if (containerSobre) {
                containerSobre.querySelectorAll("source").forEach(s => s.remove());
                const img = containerSobre.querySelector("img");
                if (img) img.src = midias.url_sobre;
            }
        }

        const contGaleria = document.getElementById("container-galeria-fotos");
        const contProdutos = document.getElementById("container-produtos");
        const tituloVitrine = document.getElementById("titulo-vitrine");

        if (midias.tipo_exibicao) {
            if (contGaleria) contGaleria.style.display = "none";
            if (contProdutos) {
                contProdutos.style.display = "none";
                contProdutos.style.marginBottom = "0";
            }

            if (midias.tipo_exibicao === 'galeria') {
                if (tituloVitrine) tituloVitrine.innerText = "Galeria";
                if (contGaleria) {
                    contGaleria.style.display = "grid";
                    renderizarGaleria(contGaleria, midias.dados_galeria);
                }
            }
            else if (midias.tipo_exibicao === 'produtos') {
                if (tituloVitrine) tituloVitrine.innerText = "Nossos Produtos";
                if (contProdutos) {
                    contProdutos.style.display = "grid";
                    renderizarProdutos(contProdutos, midias.dados_produtos);
                }
            }
            else if (midias.tipo_exibicao === 'ambos') {
                if (tituloVitrine) tituloVitrine.innerText = "Vitrine e Produtos";
                if (contProdutos) {
                    contProdutos.style.display = "grid";
                    contProdutos.style.marginBottom = "40px";
                    renderizarProdutos(contProdutos, midias.dados_produtos);
                }
                if (contGaleria) {
                    contGaleria.style.display = "grid";
                    renderizarGaleria(contGaleria, midias.dados_galeria);
                }
            }
        }
    }

    // Logotipo e Redes Sociais
    if (infoB) {
        if (infoB.url_logo) {
            const imgLogo = document.getElementById('logo-barbearia-home');
            const containerLogo = document.getElementById('container-logo-home');
            if (imgLogo && containerLogo) {
                imgLogo.src = infoB.url_logo;
                containerLogo.style.display = 'block';
            }
        }

        const redes = document.querySelector(".redes-sociais");
        if (redes) {
            const links = redes.querySelectorAll("a");
            if (links.length >= 3) {
                if (infoB.instagram) links[0].href = infoB.instagram;
                if (infoB.facebook) links[1].href = infoB.facebook;
                if (infoB.whatsapp) {
                    const cleanNum = infoB.whatsapp.replace(/\D/g, "");
                    links[2].href = `https://wa.me/55${cleanNum}`;
                }
            }
        }
    }
}

function renderizarGaleria(container, fotos) {
    if (!fotos || fotos.length === 0) return;
    container.innerHTML = fotos.map(url =>
        `<img src="${url}" alt="Trabalho do Barbeiro" style="width:100%; height:200px; object-fit:cover; border-radius:4px;">`
    ).join("");
}

function renderizarProdutos(container, produtos) {
    if (!produtos || produtos.length === 0) return;
    const produtosExibicao = produtos.slice(0, 4);

    container.innerHTML = produtosExibicao.map(p => `
        <div class="card-produto-vitrine" style="position: relative; overflow: hidden; border-radius: 4px;">
            <img src="${p.url}" alt="${p.nome}" style="width:100%; height:200px; object-fit:cover; display: block; border-radius:4px; transition: transform 0.3s;">
            <div style="position: absolute; bottom: 0; left: 0; width: 100%; background: rgba(0,0,0,0.8); padding: 8px; text-align: center;">
                <h4 style="font-size: 0.8rem; color: #fff; margin-bottom: 2px;">${p.nome}</h4>
                <p style="color: var(--cor-primaria); font-weight: bold; font-size: 0.9rem;">R$ ${parseFloat(p.preco).toFixed(2).replace('.', ',')}</p>
            </div>
        </div>
    `).join("");
}

/* ==========================================================================
   7. INICIALIZAÇÃO GERAL
   ========================================================================== */
document.addEventListener("DOMContentLoaded", () => {
    renderizarServicosNaHome();
    carregarConteudoPersonalizado();
});