/* Cine Terror — protótipo front-end (v0.2)
 * Os dados ficam no navegador (localStorage). Numa próxima etapa serão
 * substituídos por um back-end (ex.: Supabase).
 */
(() => {
  "use strict";

  const LIBERA_EM = 0.9;          // RF06/RF07: 90% assistido
  const CREDITOS_POR_AVALIACAO = 10; // RF09

  // ---------- Armazenamento ----------
  const memoria = {};
  const db = {
    get(chave, padrao) {
      try {
        const v = localStorage.getItem("ct_" + chave);
        return v === null ? padrao : JSON.parse(v);
      } catch { return chave in memoria ? memoria[chave] : padrao; }
    },
    set(chave, valor) {
      memoria[chave] = valor;
      try { localStorage.setItem("ct_" + chave, JSON.stringify(valor)); } catch { /* modo privado */ }
    },
  };

  // ---------- Utilidades ----------
  const $ = (s, el = document) => el.querySelector(s);
  const app = $("#app");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const normaliza = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const formataTempo = (seg) => {
    seg = Math.max(0, Math.floor(seg));
    const h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
    return h ? `${h}h${String(m).padStart(2, "0")}min` : `${m}:${String(s).padStart(2, "0")}`;
  };

  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
  }

  // ---------- Segurança (RNF02): senha com sal + SHA-256 ----------
  async function hashSenha(senha, sal) {
    const dados = new TextEncoder().encode(sal + ":" + senha);
    const buf = await crypto.subtle.digest("SHA-256", dados);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  const novoSal = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

  // ---------- Usuários (RF01, RF02) ----------
  const usuarios = () => db.get("usuarios", {});
  const usuarioAtual = () => {
    const email = db.get("sessao", null);
    return email ? usuarios()[email] || null : null;
  };
  function salvaUsuario(u) {
    const todos = usuarios();
    todos[u.email] = u;
    db.set("usuarios", todos);
  }
  const ehAdm = (u) => !!u && u.papel === "adm";

  // Garante que as contas pré-criadas (ADM e Jéssika) existam neste navegador.
  (function criaContasPadrao() {
    const todos = usuarios();
    let mudou = false;
    for (const c of window.CONTAS_PADRAO || []) {
      const atual = todos[c.email];
      if (!atual) {
        todos[c.email] = { ...c, creditos: 0, criadoEm: Date.now() };
        mudou = true;
      } else if (atual.papel !== c.papel || atual.hash !== c.hash) {
        todos[c.email] = { ...atual, papel: c.papel, sal: c.sal, hash: c.hash, nome: c.nome };
        mudou = true;
      }
    }
    for (const u of Object.values(todos)) if (!u.papel) { u.papel = "usuario"; mudou = true; }
    if (mudou) db.set("usuarios", todos);
  })();

  // ---------- Filmes (RF03) ----------
  const filmes = () => [...window.FILMES_INICIAIS, ...db.get("filmes_extra", [])];
  const filmePorId = (id) => filmes().find((f) => f.id === id);

  // ---------- Avaliações (RF06, RF08, RF09) ----------
  const avaliacoes = () => db.get("avaliacoes", {});
  function mediaDo(filmeId) {
    const notas = Object.values(avaliacoes()[filmeId] || {});
    if (!notas.length) return { media: 0, total: 0 };
    return { media: notas.reduce((a, b) => a + b, 0) / notas.length, total: notas.length };
  }
  const estrelas = (n) => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));

  // ---------- Progresso assistido (RF05) ----------
  // Guardamos os trechos realmente assistidos como intervalos [início, fim].
  // Pular trechos (seek) não conta como assistido.
  const progressoTodos = () => db.get("progresso", {});
  function progressoDe(email, filmeId) {
    return (progressoTodos()[email] || {})[filmeId] || { trechos: [], duracao: 0 };
  }
  function salvaProgresso(email, filmeId, p) {
    const todos = progressoTodos();
    todos[email] = todos[email] || {};
    todos[email][filmeId] = p;
    db.set("progresso", todos);
  }
  function adicionaTrecho(trechos, a, b) {
    const lista = [...trechos, [a, b]].sort((x, y) => x[0] - y[0]);
    const unidos = [];
    for (const t of lista) {
      const ult = unidos[unidos.length - 1];
      if (ult && t[0] <= ult[1] + 0.5) ult[1] = Math.max(ult[1], t[1]);
      else unidos.push([t[0], t[1]]);
    }
    return unidos;
  }
  const segundosAssistidos = (trechos) => trechos.reduce((s, [a, b]) => s + (b - a), 0);
  const percentual = (p) => (p.duracao ? Math.min(1, segundosAssistidos(p.trechos) / p.duracao) : 0);

  // ---------- Comentários (RF07) ----------
  const comentarios = () => db.get("comentarios", {});


  // ---------- Peças visuais ----------
  const ic = (nome, cls = "") => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${nome}"/></svg>`;
  const estrelasSVG = (n, cls = "") =>
    `<span class="estrelas ${cls}" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => ic("estrela", i <= Math.round(n) ? "cheia" : "")).join("")}</span>`;
  const iniciais = (nome) => esc(String(nome).trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase());
  const linkFilme = (f) => `#/filme/${encodeURIComponent(f.id)}`;
  const legenda = (f) => `${esc(f.ano)}, ${esc(f.diretor)}`;

  // ---------- Layout ----------
  function atualizaChrome(rota) {
    const u = usuarioAtual();
    const logado = !!u;
    document.body.classList.toggle("logado", logado);
    $("#topbar").hidden = !logado;
    $("#tabbar").hidden = !logado;
    if (u) $("#credits span").textContent = u.creditos || 0;
    const adm = ehAdm(u);
    $("#selo").hidden = !adm;
    document.querySelectorAll("[data-adm]").forEach((el) => (el.hidden = !adm));
    document.querySelectorAll("[data-tab]").forEach((a) => {
      const ativo = a.dataset.tab === rota;
      a.classList.toggle("ativo", ativo);
      if (ativo) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  // ---------- Entrar / Criar conta ----------
  function telaLogin(modo = "login") {
    atualizaChrome();
    const cadastro = modo === "cadastro";
    const capas = filmes().slice(0, 6);
    const mosaico = [...capas, ...capas, ...capas].map((f) => `<img src="${esc(f.imagem)}" alt="" loading="lazy">`).join("");

    app.innerHTML = `
      <section class="entrada">
        <div class="mosaico" aria-hidden="true">${mosaico}</div>
        <div class="entrada-painel">
          <p class="marca grande">${ic("chama")}Cine Terror</p>
          <p class="entrada-frase">Clássicos do terror, avaliados só por quem assistiu até o fim.</p>
          <form id="formAuth" class="formulario" novalidate>
            <h1 class="entrada-titulo">${cadastro ? "Criar sua conta" : "Entrar"}</h1>
            ${cadastro ? `<label class="campo"><span>Nome</span><input name="nome" autocomplete="name" required minlength="2"></label>` : ""}
            <label class="campo"><span>E-mail</span><input name="email" type="email" autocomplete="email" required></label>
            <label class="campo"><span>Senha</span><input name="senha" type="password" autocomplete="${cadastro ? "new-password" : "current-password"}" required minlength="6"></label>
            <p class="erro" id="erro" role="alert"></p>
            <button class="btn primario" type="submit">${cadastro ? "Criar conta" : "Entrar"}</button>
            <p class="troca">${cadastro ? `Já tem conta? <a href="#/login">Entrar</a>` : `Primeira vez aqui? <a href="#/cadastro">Criar conta</a>`}</p>
          </form>
        </div>
      </section>`;

    $("#formAuth").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const email = String(f.get("email") || "").trim().toLowerCase();
      const senha = String(f.get("senha") || "");
      const erro = $("#erro");
      if (!/^\S+@\S+\.\S+$/.test(email)) return (erro.textContent = "Informe um e-mail válido.");
      if (senha.length < 6) return (erro.textContent = "A senha precisa ter pelo menos 6 caracteres.");

      if (cadastro) {
        const nome = String(f.get("nome") || "").trim();
        if (nome.length < 2) return (erro.textContent = "Informe seu nome.");
        if (usuarios()[email]) return (erro.textContent = "Já existe uma conta com esse e-mail. Entre com ela.");
        const sal = novoSal();
        salvaUsuario({ nome, email, papel: "usuario", sal, hash: await hashSenha(senha, sal), creditos: 0, criadoEm: Date.now() });
        db.set("sessao", email);
        toast(`Conta criada. Bem-vindo(a), ${nome.split(" ")[0]}!`);
      } else {
        const u = usuarios()[email];
        if (!u || (await hashSenha(senha, u.sal)) !== u.hash) return (erro.textContent = "E-mail ou senha incorretos.");
        db.set("sessao", email);
        toast(`Olá de novo, ${u.nome.split(" ")[0]}!`);
      }
      location.hash = "#/";
    });
  }

  // ---------- Catálogo ----------
  function cardFilme(f, email) {
    const { media, total } = mediaDo(f.id);
    const pct = Math.round(percentual(progressoDe(email, f.id)) * 100);
    return `
      <a class="cartaz" href="${linkFilme(f)}">
        <div class="cartaz-img">
          <img src="${esc(f.imagem)}" alt="" loading="lazy">
          ${total ? `<span class="nota-selo">${ic("estrela")}${media.toFixed(1)}</span>` : ""}
          ${pct ? `<span class="pavio-mini" aria-label="${pct}% assistido"><i style="width:${pct}%"></i></span>` : ""}
        </div>
        <strong>${esc(f.titulo)}</strong>
        <small>${legenda(f)}</small>
      </a>`;
  }

  function escolheDestaque(email) {
    const lista = filmes();
    const emAndamento = lista
      .map((f) => ({ f, p: percentual(progressoDe(email, f.id)) }))
      .filter((x) => x.p > 0 && x.p < LIBERA_EM)
      .sort((a, b) => b.p - a.p)[0];
    if (emAndamento) return { f: emAndamento.f, motivo: "Continue de onde parou", pct: emAndamento.p };
    const melhor = lista
      .map((f) => ({ f, ...mediaDo(f.id) }))
      .filter((x) => x.total)
      .sort((a, b) => b.media - a.media)[0];
    if (melhor) return { f: melhor.f, motivo: "O mais bem avaliado pela comunidade", pct: 0 };
    return { f: lista[0], motivo: "Para começar a noite", pct: 0 };
  }

  function telaCatalogo() {
    const u = usuarioAtual();
    atualizaChrome("home");
    const { f: d, motivo, pct } = escolheDestaque(u.email);
    const andamento = filmes()
      .map((f) => ({ f, p: percentual(progressoDe(u.email, f.id)) }))
      .filter((x) => x.p > 0)
      .sort((a, b) => b.p - a.p);

    app.innerHTML = `
      <section class="destaque" id="destaque">
        <div class="destaque-fundo" style="background-image:url('${esc(d.imagem)}')"></div>
        <div class="destaque-conteudo">
          <a href="${linkFilme(d)}" class="destaque-capa"><img src="${esc(d.imagem)}" alt="Cartaz de ${esc(d.titulo)}"></a>
          <div class="destaque-texto">
            <p class="destaque-motivo">${motivo}</p>
            <h1 class="titulo-cartaz">${esc(d.titulo)}</h1>
            <p class="meta">${esc(d.ano)}, dirigido por ${esc(d.diretor)}</p>
            <p class="destaque-sinopse">${esc(d.sinopse)}</p>
            <a class="btn primario" href="${linkFilme(d)}">${ic("play")}${pct ? `Continuar (${Math.floor(pct * 100)}%)` : "Assistir"}</a>
          </div>
        </div>
      </section>

      <label class="busca">
        ${ic("busca")}
        <input id="busca" type="search" placeholder="Buscar pelo título" aria-label="Buscar filme pelo título" autocomplete="off">
      </label>

      ${andamento.length ? `
        <section class="secao" id="andamento">
          <h2>Continue assistindo</h2>
          <div class="trilho">
            ${andamento.map(({ f, p }) => `
              <a class="trilho-item" href="${linkFilme(f)}">
                <img src="${esc(f.imagem)}" alt="" loading="lazy">
                <div><strong>${esc(f.titulo)}</strong>
                <span class="pavio-mini"><i style="width:${p * 100}%"></i></span>
                <small>${p >= LIBERA_EM ? "Avaliação liberada" : `${Math.floor(p * 100)}% assistido`}</small></div>
              </a>`).join("")}
          </div>
        </section>` : ""}

      <section class="secao">
        <h2 id="tituloGrade">Todos os filmes</h2>
        <div class="grade" id="grade"></div>
      </section>`;

    const grade = $("#grade");
    const desenha = (termo = "") => {
      const t = normaliza(termo.trim());
      const lista = filmes().filter((f) => normaliza(f.titulo).includes(t));
      $("#destaque").hidden = !!t;
      if ($("#andamento")) $("#andamento").hidden = !!t;
      $("#tituloGrade").textContent = t ? `Resultados para “${termo.trim()}”` : "Todos os filmes";
      grade.innerHTML = lista.length
        ? lista.map((f) => cardFilme(f, u.email)).join("")
        : `<p class="vazio">Nenhum filme com esse título. Tente outra palavra.</p>`;
    };
    $("#busca").addEventListener("input", (e) => desenha(e.target.value));
    desenha();
  }

  // ---------- Página do filme ----------
  let limpaPlayer = null;

  function telaFilme(id) {
    const u = usuarioAtual();
    const f = filmePorId(id);
    atualizaChrome("home");
    if (!f) {
      app.innerHTML = `<p class="vazio">Esse filme não existe mais. <a href="#/">Ver todos os filmes</a></p>`;
      return;
    }

    app.innerHTML = `
      <article class="pagina-filme">
        <a href="#/" class="voltar">${ic("voltar")}Filmes</a>
        <div class="tela">
          <video id="video" controls playsinline preload="metadata" poster="${esc(f.imagem)}" src="${esc(f.video)}"></video>
        </div>

        <div class="pagina-colunas">
          <div class="pagina-info">
            <h1 class="titulo-cartaz">${esc(f.titulo)}</h1>
            <p class="meta">${esc(f.ano)}, dirigido por ${esc(f.diretor)}</p>
            <div class="nota-resumo" id="media"></div>
            <p class="sinopse">${esc(f.sinopse)}</p>
          </div>

          <section class="vela" id="vela" aria-label="Progresso para liberar a avaliação">
            <div class="vela-topo">
              <p><b id="pctTxt">0%</b> assistido</p>
              <span id="tempoTxt">Carregando duração…</span>
            </div>
            <div class="pavio">
              <i id="pctBar"><span class="chama"></span></i>
              <span class="trava" style="left:${LIBERA_EM * 100}%">${ic("cadeado", "fechado")}${ic("aberto", "aberto")}</span>
            </div>
            <p class="vela-dica" id="velaDica"></p>
            <label class="vel">Velocidade
              <select id="vel">
                <option value="1">1x</option><option value="1.5">1,5x</option><option value="2">2x</option>
                <option value="4">4x</option><option value="8">8x</option><option value="16">16x, para apresentação</option>
              </select>
            </label>
          </section>
        </div>

        <section id="interacao"></section>
      </article>`;

    const video = $("#video");
    let prog = progressoDe(u.email, f.id);
    let liberado = percentual(prog) >= LIBERA_EM;
    let ultimo = null;
    let ultimoSalvo = 0;

    const desenhaMedia = () => {
      const { media, total } = mediaDo(f.id);
      $("#media").innerHTML = total
        ? `${estrelasSVG(media)}<b>${media.toFixed(1)}</b><span>${total} ${total === 1 ? "avaliação" : "avaliações"}</span>`
        : `${estrelasSVG(0, "apagadas")}<span>Ninguém avaliou ainda</span>`;
    };

    const desenhaProgresso = () => {
      const p = percentual(prog);
      $("#pctTxt").textContent = `${Math.floor(p * 100)}%`;
      $("#pctBar").style.width = `${p * 100}%`;
      $("#tempoTxt").textContent = prog.duracao
        ? `${formataTempo(segundosAssistidos(prog.trechos))} de ${formataTempo(prog.duracao)}`
        : "Carregando duração…";
      $("#vela").classList.toggle("aberta", liberado);
      $("#velaDica").textContent = liberado
        ? "Avaliação e comentários liberados."
        : `Faltam ${Math.max(0, Math.ceil((LIBERA_EM - p) * 100))}% para liberar avaliação e comentários. Trechos pulados não contam.`;
      if (!liberado && p >= LIBERA_EM) {
        liberado = true;
        salvaProgresso(u.email, f.id, prog);
        $("#vela").classList.add("aberta", "acabou-de-abrir");
        $("#velaDica").textContent = "Avaliação e comentários liberados.";
        toast("Avaliação e comentários liberados");
        desenhaInteracao();
      }
    };

    const salva = (forcar) => {
      const agora = Date.now();
      if (forcar || agora - ultimoSalvo > 3000) {
        salvaProgresso(u.email, f.id, prog);
        ultimoSalvo = agora;
      }
    };

    function desenhaInteracao() {
      const box = $("#interacao");
      if (!liberado) {
        // Critério de aceite 1: botões NÃO são exibidos antes de 90%.
        box.innerHTML = `
          <div class="aviso-trancado">
            ${ic("cadeado")}
            <p><b>Assista para avaliar e comentar.</b> Aqui as notas são só de quem viu o filme até o fim, por isso são confiáveis.</p>
          </div>
          ${listaComentarios()}`;
        return;
      }
      const minha = (avaliacoes()[f.id] || {})[u.email] || 0;
      box.innerHTML = `
        <div class="bloco avaliar">
          <h2>${minha ? "Sua nota" : "Dê sua nota"}</h2>
          <div class="estrelas-input" role="radiogroup" aria-label="Nota de 1 a 5">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" aria-checked="${n === minha}" aria-label="${n} estrela${n > 1 ? "s" : ""}" data-nota="${n}" class="${n <= minha ? "on" : ""}">${ic("estrela")}</button>`).join("")}
          </div>
          <p class="apoio">${minha ? "Você pode mudar sua nota quando quiser." : `Sua primeira nota neste filme vale ${CREDITOS_POR_AVALIACAO} créditos.`}</p>
        </div>
        <form class="bloco formulario" id="formComentario">
          <h2>Comentar</h2>
          <textarea name="texto" rows="3" maxlength="500" placeholder="O que esse filme te fez sentir?" aria-label="Seu comentário" required></textarea>
          <button class="btn primario" type="submit">Publicar comentário</button>
        </form>
        ${listaComentarios()}`;

      box.querySelectorAll("[data-nota]").forEach((b) =>
        b.addEventListener("click", () => {
          const nota = Number(b.dataset.nota);
          const todas = avaliacoes();
          todas[f.id] = todas[f.id] || {};
          const primeira = !todas[f.id][u.email];
          todas[f.id][u.email] = nota;
          db.set("avaliacoes", todas);
          if (primeira) {
            const atual = usuarioAtual();
            atual.creditos = (atual.creditos || 0) + CREDITOS_POR_AVALIACAO;
            salvaUsuario(atual);
            atualizaChrome("home");
            toast(`Nota salva. +${CREDITOS_POR_AVALIACAO} créditos`);
          } else toast("Nota atualizada");
          desenhaMedia();
          desenhaInteracao();
        })
      );

      $("#formComentario").addEventListener("submit", (e) => {
        e.preventDefault();
        const texto = String(new FormData(e.target).get("texto") || "").trim();
        if (!texto) return;
        const todos = comentarios();
        todos[f.id] = todos[f.id] || [];
        todos[f.id].unshift({ email: u.email, nome: u.nome, texto, data: Date.now() });
        db.set("comentarios", todos);
        toast("Comentário publicado");
        desenhaInteracao();
      });
    }

    function listaComentarios() {
      const lista = comentarios()[f.id] || [];
      return `
        <section class="comentarios">
          <h2>Comentários${lista.length ? ` <span class="contagem">${lista.length}</span>` : ""}</h2>
          ${lista.length
            ? lista.map((c) => `
              <div class="comentario">
                <span class="avatar pequeno">${iniciais(c.nome)}</span>
                <div>
                  <p class="comentario-autor"><b>${esc(c.nome)}</b><time>${new Date(c.data).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}</time></p>
                  <p>${esc(c.texto)}</p>
                </div>
              </div>`).join("")
            : `<p class="vazio">${liberado ? "Seja a primeira pessoa a comentar." : "Ainda não há comentários."}</p>`}
        </section>`;
    }

    // --- Monitoramento do player ---
    video.addEventListener("loadedmetadata", () => {
      if (isFinite(video.duration) && video.duration > 0) {
        prog.duracao = video.duration;
        desenhaProgresso();
      }
    });
    video.addEventListener("play", () => { ultimo = video.currentTime; });
    video.addEventListener("seeking", () => { ultimo = null; }); // pulo: não conta
    video.addEventListener("seeked", () => { ultimo = video.currentTime; });
    video.addEventListener("timeupdate", () => {
      const t = video.currentTime;
      if (ultimo !== null && !video.paused && !video.seeking) {
        const d = t - ultimo;
        const limite = 1.5 * video.playbackRate + 1; // avanço natural entre dois eventos
        if (d > 0 && d <= limite) {
          prog.trechos = adicionaTrecho(prog.trechos, ultimo, t);
          desenhaProgresso();
          salva(false);
        }
      }
      ultimo = t;
    });
    video.addEventListener("pause", () => salva(true));
    video.addEventListener("ended", () => salva(true));
    video.addEventListener("error", () => toast("O vídeo não carregou. Verifique sua conexão e tente de novo."));

    $("#vel").addEventListener("change", (e) => { video.playbackRate = Number(e.target.value); });

    desenhaMedia();
    desenhaProgresso();
    desenhaInteracao();

    limpaPlayer = () => { salva(true); video.pause(); video.removeAttribute("src"); video.load(); };
  }

  // ---------- Cadastrar filme (ADM) ----------
  function telaNovoFilme() {
    atualizaChrome("novo");
    app.innerHTML = `
      <section class="pagina-estreita">
        <h1 class="titulo-pagina">Cadastrar filme</h1>
        <div class="novo-filme">
          <div class="previa" id="previa" aria-hidden="true"><span>A capa aparece aqui</span></div>
          <form id="formFilme" class="formulario" novalidate>
            <label class="campo"><span>Título</span><input name="titulo" required maxlength="120"></label>
            <label class="campo"><span>Sinopse</span><textarea name="sinopse" rows="4" required maxlength="800"></textarea></label>
            <div class="duas">
              <label class="campo"><span>Ano</span><input name="ano" type="number" inputmode="numeric" min="1890" max="2100" required></label>
              <label class="campo"><span>Direção</span><input name="diretor" required maxlength="80"></label>
            </div>
            <label class="campo"><span>Link da capa</span><input name="imagem" type="url" placeholder="https://…/capa.jpg" required></label>
            <label class="campo"><span>Link do vídeo (.mp4)</span><input name="video" type="url" placeholder="https://…/filme.mp4" required></label>
            <p class="erro" id="erro" role="alert"></p>
            <button class="btn primario" type="submit">Cadastrar filme</button>
          </form>
        </div>
      </section>`;

    const previa = $("#previa");
    $("input[name=imagem]").addEventListener("input", (e) => {
      const url = e.target.value.trim();
      previa.innerHTML = /^https?:\/\/\S+$/i.test(url)
        ? `<img src="${esc(url)}" alt="" onerror="this.parentNode.innerHTML='<span>Não foi possível abrir essa imagem</span>'">`
        : `<span>A capa aparece aqui</span>`;
    });

    $("#formFilme").addEventListener("submit", (e) => {
      e.preventDefault();
      const d = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, String(v).trim()]));
      const erro = $("#erro");
      const urlOk = (s) => /^https?:\/\/\S+$/i.test(s);
      const ano = Number(d.ano);
      if (!d.titulo || !d.sinopse || !d.diretor) return (erro.textContent = "Preencha título, sinopse e direção.");
      if (!(ano >= 1890 && ano <= 2100)) return (erro.textContent = "Informe um ano entre 1890 e 2100.");
      if (!urlOk(d.imagem) || !urlOk(d.video)) return (erro.textContent = "Os links da capa e do vídeo precisam começar com http:// ou https://.");
      const id = normaliza(d.titulo).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Date.now().toString(36);
      const extras = db.get("filmes_extra", []);
      extras.push({ id, titulo: d.titulo, sinopse: d.sinopse, ano, diretor: d.diretor, imagem: d.imagem, video: d.video });
      db.set("filmes_extra", extras);
      toast("Filme cadastrado");
      location.hash = `#/filme/${encodeURIComponent(id)}`;
    });
  }

  // ---------- Perfil ----------
  function telaPerfil() {
    const u = usuarioAtual();
    atualizaChrome("perfil");
    const meus = progressoTodos()[u.email] || {};
    const minhasNotas = Object.entries(avaliacoes()).filter(([, n]) => n[u.email]).length;
    const vistos = Object.entries(meus)
      .map(([id, p]) => ({ f: filmePorId(id), pct: percentual(p) }))
      .filter((x) => x.f && x.pct > 0)
      .sort((a, b) => b.pct - a.pct);

    app.innerHTML = `
      <section class="pagina-estreita">
        <header class="perfil-cab">
          <span class="avatar">${iniciais(u.nome)}</span>
          <div>
            <h1>${esc(u.nome)}</h1>
            <p>${esc(u.email)}</p>
            <span class="papel ${ehAdm(u) ? "adm" : ""}">${ehAdm(u) ? "Administradora e dev" : "Assinante"}</span>
          </div>
        </header>

        <dl class="numeros">
          <div class="destaque-num"><dt>Créditos</dt><dd>${ic("ingresso")}${u.creditos || 0}</dd></div>
          <div><dt>Avaliações</dt><dd>${minhasNotas}</dd></div>
          <div><dt>Filmes concluídos</dt><dd>${vistos.filter((v) => v.pct >= LIBERA_EM).length}</dd></div>
        </dl>
        <p class="apoio">Cada filme que você avalia rende ${CREDITOS_POR_AVALIACAO} créditos. Em breve eles viram desconto na loja e na assinatura.</p>

        <section class="secao">
          <h2>Seus filmes</h2>
          ${vistos.length
            ? `<div class="lista-filmes">${vistos.map(({ f, pct }) => `
              <a class="linha-filme" href="${linkFilme(f)}">
                <img src="${esc(f.imagem)}" alt="" loading="lazy">
                <div>
                  <strong>${esc(f.titulo)}</strong>
                  <span class="pavio-mini"><i style="width:${pct * 100}%"></i></span>
                  <small>${pct >= LIBERA_EM ? "Concluído, avaliação liberada" : `${Math.floor(pct * 100)}% assistido`}</small>
                </div>
              </a>`).join("")}</div>`
            : `<p class="vazio">Você ainda não começou nenhum filme. <a href="#/">Escolha um no catálogo</a>.</p>`}
        </section>

        <button class="btn fantasma" id="sair">${ic("sair")}Sair da conta</button>
      </section>`;

    $("#sair").addEventListener("click", () => {
      db.set("sessao", null);
      location.hash = "#/login";
    });
  }

  // ---------- Painel (ADM) ----------
  function telaPainel() {
    atualizaChrome("painel");
    const todos = Object.values(usuarios()).sort((a, b) => (a.papel === b.papel ? a.nome.localeCompare(b.nome) : a.papel === "adm" ? -1 : 1));
    const totalNotas = Object.values(avaliacoes()).reduce((s, n) => s + Object.keys(n).length, 0);
    const totalComent = Object.values(comentarios()).reduce((s, l) => s + l.length, 0);
    const extras = db.get("filmes_extra", []);

    app.innerHTML = `
      <section class="pagina-estreita">
        <h1 class="titulo-pagina">Painel</h1>
        <dl class="numeros">
          <div><dt>Filmes</dt><dd>${filmes().length}</dd></div>
          <div><dt>Avaliações</dt><dd>${totalNotas}</dd></div>
          <div><dt>Comentários</dt><dd>${totalComent}</dd></div>
        </dl>

        <section class="secao">
          <h2>Usuários <span class="contagem">${todos.length}</span></h2>
          <div class="lista">
            ${todos.map((x) => `
              <div class="item">
                <span class="avatar pequeno">${iniciais(x.nome)}</span>
                <div class="item-texto"><b>${esc(x.nome)}</b><small>${esc(x.email)}</small></div>
                ${x.papel === "adm" ? `<span class="selo">ADM</span>` : ""}
                <span class="item-creditos">${ic("ingresso")}${x.creditos || 0}</span>
              </div>`).join("")}
          </div>
        </section>

        <section class="secao">
          <h2>Filmes cadastrados aqui <span class="contagem">${extras.length}</span></h2>
          ${extras.length
            ? `<div class="lista">${extras.map((f) => `
              <div class="item">
                <div class="item-texto"><b>${esc(f.titulo)}</b><small>${legenda(f)}</small></div>
                <button class="btn mini" data-remover="${esc(f.id)}">Remover</button>
              </div>`).join("")}</div>`
            : `<p class="vazio">Nenhum filme além do catálogo inicial. <a href="#/novo">Cadastrar filme</a></p>`}
        </section>

        <section class="secao zona-teste">
          <h2>Dados de teste</h2>
          <p class="apoio">Apaga progresso, notas, comentários e créditos salvos neste navegador. Contas e filmes continuam.</p>
          <button class="btn fantasma perigo" id="resetar">Zerar dados de teste</button>
        </section>
      </section>`;

    app.querySelectorAll("[data-remover]").forEach((b) =>
      b.addEventListener("click", () => {
        db.set("filmes_extra", db.get("filmes_extra", []).filter((f) => f.id !== b.dataset.remover));
        toast("Filme removido");
        telaPainel();
      })
    );
    $("#resetar").addEventListener("click", () => {
      if (!confirm("Zerar progresso, notas, comentários e créditos deste navegador?")) return;
      db.set("progresso", {});
      db.set("avaliacoes", {});
      db.set("comentarios", {});
      const us = usuarios();
      Object.values(us).forEach((x) => (x.creditos = 0));
      db.set("usuarios", us);
      toast("Dados de teste zerados");
      telaPainel();
    });
  }

  // ---------- Rotas ----------
  function rotear() {
    if (limpaPlayer) { limpaPlayer(); limpaPlayer = null; }
    const partes = (location.hash.replace(/^#\/?/, "") || "").split("/");
    const [rota, param] = partes;
    const logado = !!usuarioAtual();

    if (!logado && rota !== "cadastro") return telaLogin("login");
    window.scrollTo(0, 0);
    switch (rota) {
      case "cadastro": return logado ? (location.hash = "#/") : telaLogin("cadastro");
      case "login": return (location.hash = "#/");
      case "filme": return telaFilme(decodeURIComponent(param || ""));
      case "novo":
      case "painel":
        if (!ehAdm(usuarioAtual())) { toast("Essa área é só para a administração."); return (location.hash = "#/"); }
        return rota === "novo" ? telaNovoFilme() : telaPainel();
      case "perfil": return telaPerfil();
      default: return telaCatalogo();
    }
  }

  window.addEventListener("hashchange", rotear);
  window.addEventListener("beforeunload", () => limpaPlayer && limpaPlayer());
  rotear();
})();
