(async () => {
  "use strict";
  if (!(await window.CityHubGate?.ready)) return;
  const $ = (s) => document.querySelector(s),
    E = (tag, cls, txt) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (txt !== undefined) e.textContent = txt;
      return e;
    },
    clone = (x) => JSON.parse(JSON.stringify(x)),
    uid = () =>
      globalThis.crypto?.randomUUID?.() ||
      Date.now() + "-" + Math.random().toString(36).slice(2);
  const norm = (s) =>
      String(s || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, ""),
    read = (k, f) => {
      try {
        return JSON.parse(localStorage.getItem("cityassist." + k)) ?? f;
      } catch {
        return f;
      }
    },
    save = (k, v) => {
      try {
        localStorage.setItem("cityassist." + k, JSON.stringify(v));
      } catch {}
    };
  let demo = clone(window.CITY_ASSIST_SEED),
    state = clone(demo),
    mode = "loading",
    role = "",
    setupRequired = false,
    rev = 0,
    view = "home",
    query = "",
    current = null,
    favs = read("favorites", []),
    recent = read("recent", []),
    checks = {},
    blocks = [],
    busy = false;
  const cats = () => state.categories,
    cat = (id) =>
      cats().find((c) => c.id === id) || { name: "Non classé", icon: "?" },
    doc = (id) => state.docs.find((d) => d.id === id),
    visible = () => state.docs.filter((d) => d.status !== "trash"),
    toast = (t) => {
      $("#toast").textContent = t;
      $("#toast").classList.add("show");
      setTimeout(() => $("#toast").classList.remove("show"), 2400);
    };
  function button(t, fn, cls = "") {
    let b = E("button", cls, t);
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  function title(t, sub) {
    let row = E("div", "section-title");
    row.append(E("h2", "", t));
    if (sub) row.append(E("span", "muted", sub));
    return row;
  }
  async function api(path, method = "GET", body) {
    const ticket = await window.CityHubGate.ticket();
    let r = await fetch("./api/" + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Assist-Ticket": ticket,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!r.headers.get("content-type")?.includes("application/json"))
      throw Error("Service partagé non configuré.");
    let j = await r.json();
    if (r.status === 401) {
      document.documentElement.dataset.hubAccess = "locked";
      location.replace("/compte/?next=assist");
      throw Error("Session expirée.");
    }
    if (!r.ok)
      throw Object.assign(Error(j.error || "Erreur serveur"), {
        status: r.status,
      });
    return j;
  }
  async function load() {
    try {
      const s = await api("session", "POST", {});
      if (!s.configured) throw Error(s.reason || "Base non connectée");
      mode = "online";
      role = s.role || "";
      setupRequired = !!s.setupRequired;
      const r = await api("data-read", "POST", {});
      state = r.data;
      rev = r.rev;
      role = r.role || "";
    } catch (e) {
      mode = "offline";
      role = "";
      setupRequired = false;
      state = { categories: [], docs: [], questions: [] };
      current = null;
      view = "home";
    }
    render();
  }
  async function sync(force = false) {
    if (mode !== "online" || busy || $("#dialog").open) return;
    const start = rev;
    try {
      const r = await api("data-read", "POST", {});
      if (busy || $("#dialog").open || start !== rev) return;
      if (r.rev !== rev || r.role !== role || force) {
        state = r.data;
        rev = r.rev;
        role = r.role || "";
        if (view === "manage" && role !== "manager") view = "home";
        render();
        if (force) toast("Documentation actualisée");
      }
    } catch (e) {
      if (force) toast("Synchronisation impossible. Réessaie.");
    }
  }
  function notice() {
    const manager = role === "manager";
    $("#notice").textContent =
      mode === "offline"
        ? "Service partagé indisponible."
        : mode !== "online"
          ? "Connexion…"
          : manager
            ? "Gestion activée avec ton compte City Hub."
            : role
              ? "Fiches protégées déverrouillées."
              : "Utilise le PIN équipe pour les fiches protégées.";
    $("#account").textContent = manager
      ? "Mon compte"
      : role
        ? "Verrouiller les fiches"
        : "PIN équipe";
    $("#refresh").hidden = mode !== "online";
  }
  function nav() {
    let n = $("#nav"),
      c = $("#categories");
    n.replaceChildren();
    c.replaceChildren();
    for (const [id, label, icon] of [
      ["home", "Accueil", "⌂"],
      ...(role === "manager" ? [["manage", "Gestion", "⚙"]] : []),
      ["codes", "Codes caisse", "▦"],
      ["favorites", "Favoris", "☆"],
      ["recent", "Récents", "◷"],
      ["questions", "Questions", "?"],
    ]) {
      let b = button(
        icon + "  " + label,
        () => go(id),
        view === id ? "active" : "",
      );
      n.append(b);
    }
    for (let a of cats()) {
      let b = button(
        a.icon + "  " + a.name,
        () => go("cat:" + a.id),
        view === "cat:" + a.id ? "active" : "",
      );
      let num = E(
        "span",
        "count",
        visible().filter((d) => d.category === a.id).length,
      );
      b.append(num);
      c.append(b);
    }
  }
  function go(v) {
    current = null;
    view = v;
    query = "";
    $("#search").value = "";
    if (location.hash) history.replaceState(null, "", location.pathname);
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function open(id) {
    if (!visible().some((d) => d.id === id)) return;
    current = id;
    query = "";
    $("#search").value = "";
    if (mode !== "demo") {
      recent = [id, ...recent.filter((x) => x !== id)].slice(0, 20);
      save("recent", recent);
    }
    history.replaceState(null, "", "#" + encodeURIComponent(id));
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function toggle(id) {
    favs = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
    save("favorites", favs);
    render();
  }
  function list(host, items) {
    if (!items.length) {
      host.append(E("div", "empty", "Aucune fiche pour le moment."));
      return;
    }
    let wrap = E("div", "list");
    for (let d of items) {
      let row = E("div", "entry"),
        ic = E("span", "entry-icon", cat(d.category).icon),
        b = button("", () => open(d.id), "entry-main");
      b.append(
        E("strong", "", d.title),
        E(
          "small",
          "",
          cat(d.category).name +
            (d.type === "code" && d.code && d.status === "published"
              ? " · " + d.code
              : ""),
        ),
      );
      row.append(
        ic,
        b,
        E(
          "span",
          "tag",
          d.locked
            ? "🔒 Équipe"
            : d.status === "published"
              ? d.starter
                ? "Guide général"
                : "Validée"
              : "À documenter",
        ),
        button(
          favs.includes(d.id) ? "★" : "☆",
          () => toggle(d.id),
          "star " + (favs.includes(d.id) ? "on" : ""),
        ),
      );
      wrap.append(row);
    }
    host.append(wrap);
  }
  function searchDocs() {
    let terms = query.trim().split(/\s+/).map(norm).filter(Boolean),
      all = norm(query);
    return visible()
      .map((d) => {
        let text = norm(
          [
            d.title,
            d.keywords,
            cat(d.category).name,
            d.code,
            ...(d.blocks || []).map((b) => b.text),
          ].join(" "),
        );
        let hit = text.includes(all) || terms.every((t) => text.includes(t));
        let score =
          (norm(d.title).includes(all) ? 20 : 0) +
          (norm(d.keywords).includes(all) ? 8 : 0) +
          terms.filter((t) => norm(d.title).includes(t)).length * 3;
        return { d, hit, score };
      })
      .filter((x) => x.hit)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.d);
  }
  function render() {
    notice();
    nav();
    let host = $("#content");
    host.replaceChildren();
    $("#hero").hidden = !!current || view === "manage" || view === "questions";
    if (mode === "loading") return;
    if (mode === "offline") {
      host.append(
        E(
          "div",
          "empty",
          "La base partagée n’est pas joignable. Vérifie le déploiement Cloudflare ou ta connexion.",
        ),
        button("Réessayer", load, "primary"),
      );
      return;
    }
    if (setupRequired)
      host.append(
        E(
          "p",
          "muted",
          "Les accès du magasin restent à configurer pour publier des fiches.",
        ),
      );
    if (current) {
      let d = doc(current);
      if (d && visible().includes(d)) {
        detail(host, d);
        return;
      }
      current = null;
    }
    if (query.trim()) {
      host.append(
        title("Résultats de recherche", searchDocs().length + " fiche(s)"),
      );
      list(host, searchDocs());
      host.append(button("Je ne trouve pas ma réponse", () => question(query)));
      return;
    }
    if (view === "home") {
      host.append(title("Explorer les rubriques"));
      let tiles = E("div", "tiles");
      for (let c of cats()) {
        let t = button("", () => go("cat:" + c.id), "tile");
        t.append(
          E("span", "glyph", c.icon),
          E("strong", "", c.name),
          E(
            "small",
            "",
            visible().filter((d) => d.category === c.id).length + " fiche(s)",
          ),
        );
        tiles.append(t);
      }
      host.append(tiles, title("Accès rapides"));
      list(
        host,
        visible()
          .filter((d) =>
            [
              "Article qui ne passe pas au scanner",
              "Faire le facing",
              "Organiser sa journée",
              "Préparer une commande",
              "Boisson 33 cl",
            ].includes(d.title),
          )
          .slice(0, 5),
      );
      host.append(button("Poser une question", () => question()));
      return;
    }
    if (view === "questions") {
      questions(host);
      return;
    }
    if (view === "manage") {
      manage(host);
      return;
    }
    let items = visible(),
      label = "Fiches";
    if (view === "codes") {
      items = items.filter((d) => d.type === "code");
      label = "Codes caisse";
    } else if (view === "favorites") {
      items = items.filter((d) => favs.includes(d.id));
      label = "Mes favoris";
    } else if (view === "recent") {
      items = recent.map(doc).filter((d) => d && visible().includes(d));
      label = "Consultées récemment";
    } else if (view.startsWith("cat:")) {
      let id = view.slice(4);
      items = items.filter((d) => d.category === id);
      label = cat(id).name;
    }
    host.append(title(label, items.length + " fiche(s)"));
    list(host, items);
  }
  function lockedBox(label) {
    let b = E("div", "locked-box");
    let fake = E("div", "locked-lines");
    fake.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) fake.append(E("span"));
    b.append(
      fake,
      E("strong", "", "🔒 " + label),
      E("p", "muted", "Cette information est réservée à l’équipe."),
      button(
        "Déverrouiller avec le code équipe",
        () => login("team"),
        "primary",
      ),
    );
    return b;
  }
  function detail(host, d, previewOnly = false) {
    if (!previewOnly)
      host.append(button("← Retour aux fiches", () => go(view)));
    let a = E("article", "detail");
    a.append(
      E("span", "tag", cat(d.category).name),
      E("h1", "", d.title),
      E(
        "span",
        "muted",
        d.status === "published"
          ? d.starter
            ? "Guide général · à adapter au magasin"
            : "Validée · " + (d.updated || "")
          : "Non validée · Ne pas utiliser comme consigne",
      ),
    );
    if (d.locked) {
      a.append(lockedBox("Fiche protégée"));
      host.append(a);
      return;
    }
    if (d.status !== "published")
      a.append(
        E(
          "div",
          "warning",
          "Cette fiche reste à documenter et à faire valider par un responsable. Aucun code ni réglage n’a été inventé.",
        ),
      );
    else if (d.starter)
      a.append(
        E(
          "div",
          "warning",
          "Bonnes pratiques générales, pas une procédure officielle Carrefour ni une validation par le responsable du magasin.",
        ),
      );
    if (d.lockedCode) a.append(lockedBox("Code article protégé"));
    if (d.type === "code" && d.code && d.status === "published") {
      a.append(
        E("h3", "", "Code article"),
        E("div", "code", d.code),
        button("Copier le code", async () => {
          try {
            await navigator.clipboard.writeText(d.code);
            toast("Code copié");
          } catch {
            toast("Copie indisponible : sélectionner le code");
          }
        }),
      );
    }
    if (d.note) a.append(E("p", "", d.note));
    for (let [i, b] of (d.blocks || []).entries()) {
      if (b.locked) {
        a.append(lockedBox("Information protégée"));
        continue;
      }
      if (b.kind === "steps" || b.kind === "checklist") {
        let list = E(b.kind === "steps" ? "ol" : "div");
        for (let [j, line] of b.text.split("\n").filter(Boolean).entries()) {
          if (b.kind === "steps") list.append(E("li", "", line));
          else {
            let l = E("label", "checkrow"),
              input = E("input");
            input.type = "checkbox";
            let key = d.id + ":" + i + ":" + j;
            input.checked = !!checks[key];
            input.onchange = () => (checks[key] = input.checked);
            l.append(input, E("span", "", line));
            list.append(l);
          }
        }
        a.append(list);
      } else if (b.kind === "warning") a.append(E("div", "warning", b.text));
      else if (b.kind === "image" || b.kind === "link") {
        if (b.kind === "image" && /^photo:[a-f0-9-]{36}$/.test(b.text)) {
          let img = E("img");
          img.alt = "Illustration de la procédure";
          img.loading = "lazy";
          a.append(img);
          api("photo-read", "POST", { id: b.text.slice(6) })
            .then((r) => {
              if (/^data:image\/(png|jpeg|webp);base64,/.test(r.data))
                img.src = r.data;
            })
            .catch(() => {
              img.alt = "Photo momentanément indisponible";
            });
        } else if (
          b.kind === "image" &&
          /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.text)
        ) {
          let img = E("img");
          img.src = b.text;
          img.alt = "Illustration de la procédure";
          a.append(img);
        } else {
          try {
            let u = new URL(b.text);
            if (u.protocol !== "https:") continue;
            let link = E(
              "a",
              "",
              b.kind === "image" ? "Ouvrir l’illustration" : "Ouvrir le lien",
            );
            link.href = u.href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            a.append(link);
          } catch {}
        }
      } else a.append(E("p", "", b.text));
    }
    if (previewOnly) {
      host.append(a);
      return;
    }
    let actions = E("div", "actionbar");
    actions.append(
      button(
        favs.includes(d.id) ? "★ Retirer des favoris" : "☆ Ajouter aux favoris",
        () => toggle(d.id),
      ),
      button("Copier le lien", async () => {
        try {
          await navigator.clipboard.writeText(location.href);
          toast("Lien copié");
        } catch {
          toast("Copier l’adresse du navigateur");
        }
      }),
      button("Signaler / proposer une correction", () => question(d.title)),
    );
    if (mode === "demo" || role === "manager")
      actions.append(
        button("Modifier la fiche", () => edit(d), "primary"),
        button("Historique", () => historyFor(d)),
        button("Supprimer", () => changeDocs([d], "trash"), "danger"),
      );
    a.append(actions);
    host.append(a);
  }
  function dialog(t, submit, handler) {
    dirty = false;
    $("#dialog").classList.remove("editor");
    $("#submit").classList.remove("delete-btn");
    $("#fields").oninput = $("#fields").onchange = null;
    $("#dialogTitle").textContent = t;
    $("#fields").replaceChildren();
    $("#formError").textContent = "";
    $("#submit").textContent = submit;
    $("#form").onsubmit = async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      $("#fields").inert = true;
      $("#formError").textContent = "";
      $("#submit").disabled = true;
      try {
        await handler();
        $("#dialog").close();
      } catch (err) {
        $("#formError").textContent = err.message;
      } finally {
        busy = false;
        $("#fields").inert = false;
        $("#submit").disabled = false;
      }
    };
    $("#dialog").showModal();
    $("#fields").scrollTop = 0;
    return $("#fields");
  }
  function field(host, label, name, value = "", type = "text") {
    let l = E("label", "field", label),
      i = E(type === "textarea" ? "textarea" : "input");
    if (type !== "textarea") i.type = type;
    i.name = name;
    i.value = value;
    l.append(i);
    host.append(l);
    return i;
  }
  function select(host, label, options, value) {
    let l = E("label", "field", label),
      s = E("select");
    for (let [v, t] of options) {
      let o = E("option", "", t);
      o.value = v;
      s.append(o);
    }
    s.value = value;
    l.append(s);
    host.append(l);
    return s;
  }
  async function mutate(next, message = "Enregistré pour l’équipe") {
    if (mode !== "online" || role !== "manager")
      throw Error("Connexion gestionnaire nécessaire.");
    let r = await api("data", "PUT", { data: next, rev });
    state = r.data;
    rev = r.rev;
    render();
    toast(message);
  }
  let dirty = false;
  function cancelDialog() {
    if (busy) return;
    if (!dirty || confirm("Quitter sans enregistrer tes modifications ?")) {
      $("#dialog").close();
      dirty = false;
    }
  }
  window.addEventListener("beforeunload", (event) => {
    if (dirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  async function shrinkImage(file) {
    if (!file.type.startsWith("image/") || file.size > 25000000)
      throw Error("Choisis une image de moins de 25 Mo.");
    const bitmap = await createImageBitmap(file);
    try {
      const c = E("canvas");
      for (const size of [1600, 1200, 900, 640]) {
        const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
        c.width = Math.max(1, Math.round(bitmap.width * scale));
        c.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(bitmap, 0, 0, c.width, c.height);
        const result = c.toDataURL("image/jpeg", 0.84);
        if (result.length <= 480000) return result;
      }
      throw Error("Image trop volumineuse.");
    } finally {
      bitmap.close();
    }
  }
  function edit(d, duplicate = false) {
    if (role !== "manager") return;
    const original = d
      ? clone(d)
      : {
          id: uid(),
          title: "",
          category: filters.cat || cats()[0]?.id,
          type: "guide",
          keywords: "",
          code: "",
          blocks: [],
          note: "",
          status: "draft",
          visibility: "public",
          protectedCode: false,
        };
    if (duplicate) {
      original.id = uid();
      original.title += " (copie)";
      original.status = "draft";
    }
    let processing = 0;
    const h = dialog(
      duplicate
        ? "Dupliquer la fiche"
        : d
          ? "Modifier la fiche"
          : "Nouvelle fiche",
      "Enregistrer",
      async () => {
        if (processing)
          throw Error("Patiente pendant la préparation de la photo.");
        const entry = collect();
        if (!entry.title || !entry.category)
          throw Error("Indique le titre et la rubrique.");
        if (entry.status === "published" && !readyDoc(entry))
          throw Error(
            "Ajoute un code, une précision ou une étape avant de publier.",
          );
        for (const b of entry.blocks) {
          if (b.kind === "image" && b.text.startsWith("data:image/")) {
            const photo = await api("photo", "POST", { data: b.text });
            const src = blocks.find((x) => x.text === b.text);
            b.text = "photo:" + photo.id;
            if (src) src.text = b.text;
          } else if (
            ["image", "link"].includes(b.kind) &&
            !(b.kind === "image" && /^photo:[a-f0-9-]{36}$/.test(b.text))
          ) {
            let ok = false;
            try {
              ok = new URL(b.text).protocol === "https:";
            } catch {}
            if (!ok)
              throw Error(
                "Vérifie les liens et les photos. Une adresse HTTPS est nécessaire.",
              );
          }
        }
        const next = clone(state),
          index = next.docs.findIndex((x) => x.id === entry.id);
        if (index < 0) next.docs.unshift(entry);
        else next.docs[index] = entry;
        const message =
          entry.status === "published"
            ? "Fiche publiée"
            : "Brouillon enregistré";
        try {
          await mutate(next, message);
        } catch (error) {
          if (error.status !== 409) throw error;
          const fresh = await api("data-read", "POST", {});
          if (fresh.role !== "manager")
            throw Error("Accès gestionnaire requis.");
          const found = fresh.data.docs.find((x) => x.id === entry.id);
          if (
            JSON.stringify(found) !== JSON.stringify(duplicate ? undefined : d)
          ) {
            throw Error(
              "Cette fiche a changé sur un autre appareil. Tes modifications sont encore dans le formulaire. Copie-les avant de fermer et d’actualiser.",
            );
          }
          if (!fresh.data.categories.some((c) => c.id === entry.category))
            throw Error(
              "Cette rubrique a été supprimée. Choisis-en une autre.",
            );
          state = fresh.data;
          rev = fresh.rev;
          const merged = clone(state),
            pos = merged.docs.findIndex((x) => x.id === entry.id);
          if (pos < 0) merged.docs.unshift(entry);
          else merged.docs[pos] = entry;
          await mutate(merged, message);
        }
        dirty = false;
      },
    );
    const modal = $("#dialog");
    modal.classList.add("editor");
    const form = E("div", "edit-form"),
      preview = E("div", "edit-preview"),
      switcher = E("div", "edit-switch");
    h.append(switcher, form, preview);
    preview.hidden = true;
    const name = field(form, "Titre de la fiche", "title", original.title);
    name.placeholder = "Ex. Préparer une commande Uber Eats";
    name.required = true;
    const grid = E("div", "edit-grid");
    form.append(grid);
    const category = select(
      grid,
      "Rubrique",
      cats().map((c) => [c.id, c.name]),
      original.category,
    );
    const type = select(grid, "Format", Object.entries(types), original.type);
    const status = select(
      grid,
      "Publication",
      [
        ["draft", "Brouillon"],
        ["published", "Publiée"],
      ],
      original.status,
    );
    const visibility = select(
      grid,
      "Accès",
      [
        ["public", "Sans PIN"],
        ["team", "PIN équipe requis"],
      ],
      original.visibility || "team",
    );
    const privacy = E("p", "edit-hint");
    form.append(privacy);
    const article = E("div", "article-code");
    form.append(article);
    const code = field(article, "Code article", "code", original.code);
    const codeProtect = checkbox(
      article,
      "Protéger le code avec le PIN équipe",
      original.protectedCode,
    );
    const note = field(
      form,
      "Résumé ou précision",
      "note",
      original.note,
      "textarea",
    );
    note.rows = 2;
    const keywords = field(
      form,
      "Mots-clés de recherche",
      "keywords",
      original.keywords,
    );
    keywords.placeholder = "Ex. livraison, retrait, commande";
    function update() {
      $("#submit").textContent =
        status.value === "draft"
          ? d?.status === "published" && !duplicate
            ? "Dépublier"
            : "Enregistrer le brouillon"
          : d?.status === "published" && !duplicate
            ? "Enregistrer"
            : "Publier";
      article.hidden = type.value !== "code" && !code.value;
      privacy.textContent =
        visibility.value === "team"
          ? "Le titre reste visible. Le PIN protège le contenu de la fiche."
          : "Le résumé et les mots-clés sont visibles sans PIN. Protège les blocs sensibles séparément.";
    }
    status.onchange = visibility.onchange = type.onchange = update;
    update();
    h.oninput = () => (dirty = true);
    h.onchange = () => (dirty = true);
    function checkbox(parent, label, checked) {
      const l = E("label", "checkrow"),
        input = E("input");
      input.type = "checkbox";
      input.checked = !!checked;
      l.append(input, E("span", "", label));
      parent.append(l);
      return input;
    }
    function collect() {
      return {
        ...original,
        title: name.value.trim(),
        category: category.value,
        type: type.value,
        code: code.value.trim(),
        protectedCode: codeProtect.checked,
        note: note.value.trim(),
        keywords: keywords.value.trim(),
        status: status.value,
        visibility: visibility.value,
        starter: false,
        updated: today(),
        blocks: blocks
          .map((b) => ({ ...b, text: b.text.trim() }))
          .filter((b) => b.text),
      };
    }
    const show = button("Aperçu", () => {
      preview.hidden = !preview.hidden;
      form.hidden = !preview.hidden;
      show.textContent = preview.hidden ? "Aperçu" : "Retour à l’édition";
      preview.replaceChildren();
      if (!preview.hidden) {
        const entry = { ...collect(), status: "published" };
        preview.append(
          E(
            "p",
            "edit-hint",
            "Aperçu après publication · contenu déverrouillé",
          ),
        );
        detail(preview, entry, true);
      }
      h.scrollTop = 0;
    });
    switcher.append(E("strong", "", "Contenu de la fiche"), show);
    const kinds = [
      ["text", "Texte"],
      ["steps", "Étapes"],
      ["checklist", "Checklist"],
      ["warning", "Attention"],
      ["image", "Photo"],
      ["link", "Lien"],
    ];
    const area = E("div", "parts"),
      add = E("div", "add-parts");
    form.append(E("h3", "", "Blocs de contenu"), area, add);
    blocks = clone(original.blocks || []);
    if (!d) blocks.push({ kind: "text", text: "" });
    for (const [kind, title] of kinds)
      add.append(
        button("+ " + title, () => {
          if (blocks.length >= 100) {
            $("#formError").textContent = "100 blocs maximum.";
            return;
          }
          blocks.push({ kind, text: "" });
          dirty = true;
          draw();
          area.lastElementChild.scrollIntoView({ block: "nearest" });
          area.lastElementChild
            .querySelector("textarea")
            .focus({ preventScroll: true });
        }),
      );
    function draw() {
      area.replaceChildren();
      blocks.forEach((b, i) => {
        const card = E("section", "edit-part"),
          top = E("div", "part-top");
        area.append(card);
        card.append(top);
        const kind = select(top, "Bloc " + (i + 1), kinds, b.kind);
        kind.onchange = () => {
          if (b.kind === "image" && /^(photo:|data:)/.test(b.text)) {
            if (
              !confirm("Retirer cette photo pour changer le type de bloc ?")
            ) {
              kind.value = b.kind;
              return;
            }
            b.text = "";
          }
          b.kind = kind.value;
          dirty = true;
          draw();
        };
        const controls = E("div", "part-controls");
        top.append(controls);
        for (const [label, step] of [
          ["↑", -1],
          ["↓", 1],
        ]) {
          const move = button(label, () => {
            [blocks[i], blocks[i + step]] = [blocks[i + step], blocks[i]];
            dirty = true;
            draw();
            area.children[i + step].scrollIntoView({ block: "nearest" });
          });
          move.setAttribute(
            "aria-label",
            step === 1 ? "Descendre le bloc" : "Monter le bloc",
          );
          move.disabled = !blocks[i + step];
          controls.append(move);
        }
        controls.append(
          button(
            "Retirer",
            () => {
              if (b.text && !confirm("Retirer ce bloc ?")) return;
              blocks.splice(i, 1);
              dirty = true;
              draw();
            },
            "danger",
          ),
        );
        const text = E("textarea");
        text.setAttribute("aria-label", "Contenu du bloc " + (i + 1));
        text.rows = ["link", "image"].includes(b.kind) ? 1 : 3;
        text.placeholder =
          {
            image: "Adresse HTTPS ou photo ci-dessous",
            link: "https://…",
            steps: "Une étape par ligne",
            checklist: "Un élément par ligne",
            warning: "Point de vigilance",
          }[b.kind] || "Écris ton texte ici…";
        const image = b.kind === "image" && /^(photo:|data:)/.test(b.text);
        text.value = image ? "" : b.text;
        text.oninput = () => (b.text = text.value);
        if (!image) card.append(text);
        if (b.kind === "image") {
          if (image) {
            const img = E("img");
            img.alt = "Photo de la fiche";
            card.append(img);
            if (b.text.startsWith("photo:"))
              api("photo-read", "POST", { id: b.text.slice(6) })
                .then((r) => (img.src = r.data))
                .catch(() => (img.alt = "Photo indisponible"));
            else img.src = b.text;
          }
          const picker = E("input");
          picker.type = "file";
          picker.accept = "image/jpeg,image/webp,image/png";
          picker.hidden = true;
          const upload = button(
            image ? "Remplacer la photo" : "Choisir une photo",
            () => picker.click(),
          );
          card.append(picker, upload);
          picker.onchange = async () => {
            const file = picker.files[0];
            if (!file) return;
            processing++;
            upload.disabled = true;
            upload.textContent = "Préparation…";
            try {
              const data = await shrinkImage(file);
              if (card.isConnected && b.kind === "image") {
                b.text = data;
                dirty = true;
                draw();
              }
            } catch {
              $("#formError").textContent =
                "Photo illisible ou trop grande. Choisis une image JPEG, PNG ou WebP de moins de 25 Mo.";
            } finally {
              processing--;
              upload.disabled = false;
              upload.textContent = "Choisir une photo";
            }
          };
        }
        const lock = checkbox(
          card,
          "PIN équipe requis pour ce bloc",
          b.protected,
        );
        lock.onchange = () => (b.protected = lock.checked);
      });
    }
    name.oninvalid = () => {
      if (form.hidden) show.click();
    };
    draw();
    name.focus();
    h.scrollTop = 0;
  }
  function categoryEdit(c) {
    let h = dialog(
      c ? "Modifier la rubrique" : "Nouvelle rubrique",
      "Enregistrer",
      async () => {
        if (!name.value.trim()) throw Error("Nom obligatoire");
        let n = clone(state),
          v = {
            id: c?.id || uid(),
            name: name.value.trim(),
            icon: icon.value.trim().slice(0, 3) || "•",
          };
        n.categories = n.categories.filter((x) => x.id !== v.id).concat(v);
        await mutate(n);
      },
    );
    let name = field(h, "Nom", "name", c?.name),
      icon = field(h, "Symbole (3 caractères maximum)", "icon", c?.icon || "•");
  }
  async function exportBackup() {
    try {
      const backup = clone(state),
        photos = new Map();
      toast("Préparation de la sauvegarde…");
      for (const d of backup.docs)
        for (const b of d.blocks || []) {
          if (b.kind === "image" && b.text.startsWith("photo:")) {
            const id = b.text.slice(6);
            if (!photos.has(id))
              photos.set(id, (await api("photo-read", "POST", { id })).data);
            b.text = photos.get(id);
          }
        }
      let a = E("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(backup, null, 2)], {
          type: "application/json",
        }),
      );
      a.download =
        "city-assist-export-" + new Date().toISOString().slice(0, 10) + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast("Sauvegarde exportée");
    } catch (e) {
      toast("Export impossible : " + e.message);
    }
  }
  function importBackup() {
    let h = dialog(
      "Importer une sauvegarde",
      "Remplacer la documentation",
      async () => {
        if (!file.files[0] || !confirmBox.checked)
          throw Error("Choisis un fichier et confirme le remplacement.");
        let incoming;
        try {
          incoming = JSON.parse(await file.files[0].text());
        } catch {
          throw Error("Fichier JSON invalide.");
        }
        if (
          !Array.isArray(incoming.categories) ||
          !Array.isArray(incoming.docs) ||
          !Array.isArray(incoming.questions)
        )
          throw Error("Sauvegarde City Assist invalide.");
        for (let d of incoming.docs) {
          if (!Array.isArray(d.blocks)) throw Error("Fiche invalide.");
          for (let b of d.blocks)
            if (
              b.kind === "image" &&
              typeof b.text === "string" &&
              b.text.startsWith("data:image/")
            ) {
              const r = await api("photo", "POST", { data: b.text });
              b.text = "photo:" + r.id;
            }
        }
        await mutate(incoming);
      },
    );
    h.append(
      E(
        "p",
        "warning",
        "Cette opération remplace les fiches, rubriques et questions de l’équipe. Exporte la version actuelle avant de continuer. Les codes d’accès ne changent pas.",
      ),
    );
    let file = E("input");
    file.type = "file";
    file.accept = ".json,application/json";
    h.append(file);
    let l = E("label", "checkrow"),
      confirmBox = E("input");
    confirmBox.type = "checkbox";
    l.append(
      confirmBox,
      E(
        "span",
        "",
        "Je confirme le remplacement de la documentation partagée.",
      ),
    );
    h.append(l);
  }
  const filters = { q: "", cat: "", tab: "active", sort: "name" };
  const statuses = {
    published: "Publiée",
    draft: "Brouillon",
    trash: "Corbeille",
  };
  const types = {
    guide: "Procédure",
    checklist: "Checklist",
    code: "Code article",
  };
  const today = () =>
    new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  function actionSheet(d) {
    const h = dialog("Options de la fiche", "Fermer", async () => {});
    h.append(E("strong", "sheet-title", d.title));
    const option = (name, fn, cls = "") =>
      h.append(
        button(
          name,
          () => {
            $("#dialog").close();
            fn();
          },
          "sheet-option " + cls,
        ),
      );
    option("Voir la fiche", () => open(d.id));
    option("Dupliquer en brouillon", () => edit(d, true));
    option(d.status === "published" ? "Repasser en brouillon" : "Publier", () =>
      changeDocs([d], d.status === "published" ? "draft" : "published"),
    );
    option("Voir l’historique", () => historyFor(d));
    option("Supprimer", () => changeDocs([d], "trash"), "danger");
  }
  function readyDoc(d) {
    return !!(
      d.title.trim() &&
      (d.type === "code"
        ? d.code.trim()
        : d.note.trim() || d.blocks.some((b) => b.text.trim()))
    );
  }
  function changeDocs(items, to) {
    if (!items.length || role !== "manager") return;
    const trash = to === "trash",
      purge = to === "purge",
      restore = items[0].status === "trash";
    const label = purge
      ? "Supprimer définitivement"
      : trash
        ? "Mettre à la corbeille"
        : restore
          ? "Restaurer en brouillon"
          : to === "draft"
            ? "Repasser en brouillon"
            : "Publier";
    const h = dialog(label, label, async () => {
      if (to === "published" && items.some((d) => !readyDoc(d)))
        throw Error("Complète le contenu ou le code avant de publier.");
      const ids = new Set(items.map((d) => d.id)),
        next = clone(state);
      if (purge)
        next.docs = next.docs.filter(
          (d) => !ids.has(d.id) || d.status !== "trash",
        );
      else
        for (const d of next.docs)
          if (ids.has(d.id)) {
            d.status = to;
            d.updated = today();
            if (trash) d.deletedAt = Date.now();
            else delete d.deletedAt;
          }
      await mutate(
        next,
        purge
          ? "Suppression effectuée"
          : trash
            ? "Fiches déplacées dans la corbeille"
            : restore
              ? "Restauration en brouillon effectuée"
              : "État mis à jour",
      );
      if (current && ids.has(current) && (trash || purge)) go("manage");
    });
    h.append(
      E(
        "p",
        "muted",
        purge
          ? "Ces fiches ne pourront plus être restaurées depuis la corbeille. Les sauvegardes antérieures restent intactes."
          : trash
            ? "Ces fiches disparaîtront de la consultation. Tu pourras les restaurer depuis Gestion."
            : restore
              ? "Ces fiches resteront en brouillon jusqu’à leur publication."
              : to === "draft"
                ? "Le contenu ne sera plus consultable par les employés."
                : "Les employés auront accès à la fiche selon ses réglages de protection.",
      ),
    );
    const list = E("ul", "confirm-docs");
    items.forEach((d) => list.append(E("li", "", d.title)));
    h.append(list);
    if (trash || purge) $("#submit").classList.add("delete-btn");
    if (purge) $("#cancel").focus();
  }
  function manage(host) {
    if (role !== "manager") return;
    const shell = E("section", "desk"),
      head = E("div", "desk-head"),
      tabs = E("div", "desk-tabs"),
      filter = E("div", "desk-filter"),
      tools = E("details", "desk-tools");
    host.append(shell);
    const heading = E("div");
    heading.append(E("h1", "", "Gestion des fiches"));
    head.append(
      heading,
      button("+ Nouvelle fiche", () => edit(), "primary"),
    );
    const results = E("div", "desk-results"),
      summary = E("div", "desk-summary");
    summary.setAttribute("aria-live", "polite");
    const term = E("input");
    term.type = "search";
    term.placeholder = "Titre, code ou mot-clé";
    term.setAttribute("aria-label", "Rechercher une fiche");
    term.value = filters.q;
    filter.append(term);
    const category = select(
      filter,
      "Rubrique",
      [["", "Toutes"], ...cats().map((c) => [c.id, c.name])],
      filters.cat,
    );
    const sort = select(
      filter,
      "Trier par",
      [
        ["name", "Titre A – Z"],
        ["date", "Plus récentes"],
        ["category", "Rubrique"],
      ],
      filters.sort,
    );
    const reset = () => {
      filters.q = term.value = "";
      filters.cat = category.value = "";
      draw();
    };
    term.oninput = () => {
      filters.q = term.value;
      draw();
    };
    category.onchange = () => {
      filters.cat = category.value;
      draw();
    };
    sort.onchange = () => {
      filters.sort = sort.value;
      draw();
    };
    const selected = new Set();
    const matches = (d, t) =>
      t === "active" ? d.status !== "trash" : d.status === t;
    function draw() {
      selected.clear();
      results.replaceChildren();
      tabs.replaceChildren();
      const trash = filters.tab === "trash";
      for (const [id, title] of [
        ["active", "Toutes"],
        ["published", "Publiées"],
        ["draft", "Brouillons"],
        ["trash", "Corbeille"],
      ]) {
        const b = button(title, () => {
          filters.tab = id;
          reset();
        });
        b.setAttribute("aria-pressed", String(filters.tab === id));
        b.append(
          E(
            "span",
            "",
            String(state.docs.filter((d) => matches(d, id)).length),
          ),
        );
        tabs.append(b);
      }
      const terms = filters.q.split(/\s+/).map(norm).filter(Boolean);
      const docs = state.docs.filter(
        (d) =>
          matches(d, filters.tab) &&
          (!filters.cat || d.category === filters.cat) &&
          terms.every((t) =>
            norm(
              [d.title, d.code, d.keywords, d.note, cat(d.category).name].join(
                " ",
              ),
            ).includes(t),
          ),
      );
      docs.sort(
        (a, b) =>
          (filters.sort === "date"
            ? b.updated.localeCompare(a.updated)
            : filters.sort === "category"
              ? cat(a.category).name.localeCompare(cat(b.category).name, "fr")
              : 0) || a.title.localeCompare(b.title, "fr", { numeric: true }),
      );
      const all = E("input");
      all.type = "checkbox";
      all.setAttribute("aria-label", "Tout sélectionner dans les résultats");
      const boxes = [];
      function count() {
        summary.replaceChildren();
        all.checked = !!docs.length && selected.size === docs.length;
        all.indeterminate = selected.size > 0 && !all.checked;
        if (docs.length) summary.append(all);
        summary.append(
          E(
            "span",
            "",
            selected.size
              ? selected.size + " sélectionnée" + (selected.size > 1 ? "s" : "")
              : docs.length + " fiche" + (docs.length > 1 ? "s" : ""),
          ),
        );
        const picked = docs.filter((d) => selected.has(d.id));
        if (selected.size) {
          if (trash)
            summary.append(
              button("Restaurer", () => changeDocs(picked, "draft")),
            );
          summary.append(
            button(
              trash ? "Supprimer définitivement" : "Supprimer",
              () => changeDocs(picked, trash ? "purge" : "trash"),
              "danger",
            ),
          );
        } else if (filters.cat || filters.q)
          summary.append(button("Effacer les filtres", reset, "ghost"));
      }
      all.onchange = () => {
        for (const box of boxes) {
          box.checked = all.checked;
          box.checked ? selected.add(box.value) : selected.delete(box.value);
        }
        count();
      };
      for (const d of docs) {
        const row = E("div", "desk-row"),
          box = E("input"),
          info = E("div", "desk-info"),
          ct = cat(d.category);
        box.type = "checkbox";
        box.value = d.id;
        box.setAttribute("aria-label", "Sélectionner " + d.title);
        boxes.push(box);
        box.onchange = () => {
          box.checked ? selected.add(d.id) : selected.delete(d.id);
          count();
        };
        const name = trash
          ? E("strong", "", d.title)
          : button(d.title, () => open(d.id), "desk-title");
        const meta = [
          ct.name,
          types[d.type],
          d.visibility === "team"
            ? "PIN équipe"
            : d.protectedCode || d.blocks.some((b) => b.protected)
              ? "Protection partielle"
              : "",
          d.updated ? d.updated.split("-").reverse().join("/") : "",
        ].filter(Boolean);
        info.append(name, E("small", "", meta.join(" · ")));
        const actions = E("div", "desk-buttons");
        if (trash)
          actions.append(
            button("Restaurer", () => changeDocs([d], "draft")),
            button(
              "Supprimer définitivement",
              () => changeDocs([d], "purge"),
              "danger",
            ),
          );
        else {
          const menu = button("•••", () => actionSheet(d));
          menu.setAttribute("aria-label", "Options de " + d.title);
          actions.append(
            button("Modifier", () => edit(d), "desk-edit"),
            menu,
          );
        }
        row.append(
          box,
          info,
          E("span", "desk-status " + d.status, statuses[d.status]),
          actions,
        );
        results.append(row);
      }
      count();
      if (!docs.length)
        results.append(
          E(
            "div",
            "empty",
            filters.q || filters.cat
              ? "Aucune fiche ne correspond à ces filtres."
              : trash
                ? "La corbeille est vide."
                : "Aucune fiche dans cette vue.",
          ),
        );
    }
    tools.append(E("summary", "", "Rubriques, accès et sauvegardes"));
    const bar = E("div", "actionbar");
    bar.append(
      button("+ Nouvelle rubrique", () => categoryEdit()),
      button("Modifier le PIN équipe", rotate),
      button("Exporter les fiches et photos", exportBackup),
      button("Importer une sauvegarde", importBackup),
    );
    tools.append(bar);
    for (const c of cats()) {
      const row = E("div", "entry");
      row.append(
        E("span", "entry-main", c.icon + "  " + c.name),
        button("Modifier", () => categoryEdit(c)),
      );
      tools.append(row);
    }
    shell.append(head, tools, tabs, filter, summary, results);
    draw();
  }
  async function historyFor(d) {
    if (mode === "demo") {
      toast("Historique partagé disponible après configuration");
      return;
    }
    try {
      let r = await api("history", "POST", { id: d.id });
      let h = dialog("Historique de la fiche", "Fermer", async () => {});
      if (!r.items.length)
        h.append(E("p", "muted", "Aucune version précédente."));
      for (let item of r.items) {
        let row = E("div", "entry");
        row.append(
          E("span", "entry-main", item.saved + " · " + item.doc.title),
          button("Restaurer", async () => {
            try {
              let n = clone(state);
              n.docs = n.docs
                .filter((x) => x.id !== d.id)
                .concat({ ...item.doc, status: "draft", deletedAt: undefined });
              await mutate(n);
              $("#dialog").close();
            } catch (e) {
              $("#formError").textContent = e.message;
            }
          }),
        );
        h.append(row);
      }
    } catch (e) {
      toast(e.message);
    }
  }
  function question(prefill = "") {
    let h = dialog("Question ou proposition", "Envoyer", async () => {
      if (!q.value.trim()) throw Error("Écris ta question.");
      if (mode !== "online" || setupRequired)
        throw Error("Service partagé non configuré.");
      {
        await api("questions", "POST", { text: q.value.trim() });
        if (role === "manager") {
          let r = await api("data-read", "POST", {});
          state = r.data;
          rev = r.rev;
          render();
        }
        toast("Question envoyée");
      }
    });
    let q = field(h, "Question ou correction", "question", prefill, "textarea");
    h.append(
      E(
        "p",
        "muted",
        "Ne pas inclure de nom, numéro de colis, données client ou identifiants.",
      ),
    );
  }
  function questions(host) {
    host.append(
      title("Questions de l’équipe"),
      button("+ Poser une question", () => question(), "primary"),
      button("Proposer une fiche", () => question("Proposition de fiche : ")),
    );
    if (role !== "manager" && mode !== "demo") {
      host.append(
        E("p", "muted", "Les questions sont transmises aux responsables."),
      );
      return;
    }
    for (let q of state.questions) {
      let r = E("div", "entry");
      r.append(
        E("span", "entry-main", q.text),
        E("span", "tag", q.status === "closed" ? "Traitée" : "Ouverte"),
        button(q.status === "closed" ? "Rouvrir" : "Traiter", async () => {
          try {
            let n = clone(state);
            n.questions.find((x) => x.id === q.id).status =
              q.status === "closed" ? "open" : "closed";
            await mutate(n);
          } catch (e) {
            toast(e.message);
          }
        }),
      );
      host.append(r);
    }
  }
  function pinField(h, label) {
    let v = field(h, label, "team", "", "text");
    v.inputMode = "numeric";
    v.maxLength = 6;
    v.pattern = "[0-9]{6}";
    v.placeholder = "6 chiffres";
    v.required = true;
    let generate = button("Générer un PIN", () => {
      let x = new Uint32Array(1);
      do {
        crypto.getRandomValues(x);
      } while (x[0] >= 4294000000);
      v.value = String(x[0] % 1000000).padStart(6, "0");
    });
    h.append(
      generate,
      E(
        "p",
        "muted",
        "Évite les suites comme 123456 ou les dates faciles à deviner.",
      ),
    );
    return v;
  }

  function login() {
    if (mode !== "online") {
      load();
      return;
    }
    const h = dialog("Fiches protégées", "Déverrouiller", async () => {
      await api("login", "POST", { code: code.value.trim() });
      await load();
      openFromHash();
    });
    const code = field(h, "PIN équipe (6 chiffres)", "code", "", "password");
    code.inputMode = "numeric";
    code.pattern = "[0-9]{6}";
    code.maxLength = 6;
    code.required = true;
  }
  function rotate() {
    const h = dialog(
      "Modifier le PIN équipe",
      "Enregistrer le PIN",
      async () => {
        if (team.value !== confirm.value)
          throw Error("Les deux PIN sont différents.");
        await api("rotate", "POST", { team: team.value });
        toast("PIN équipe mis à jour");
      },
    );
    h.append(
      E(
        "p",
        "muted",
        "Les employés devront saisir le nouveau PIN pour consulter les fiches protégées.",
      ),
    );
    const team = pinField(h, "Nouveau PIN équipe"),
      confirm = field(h, "Confirmer le PIN", "confirm", "", "password");
    confirm.inputMode = "numeric";
    confirm.pattern = "[0-9]{6}";
    confirm.maxLength = 6;
    confirm.required = true;
  }
  $("#account").onclick = async () => {
    if (role === "manager") {
      location.assign("/compte/");
      return;
    }
    if (role) {
      try {
        await api("logout", "POST");
        if (view === "manage") view = "home";
        await load();
      } catch (e) {
        toast(e.message);
      }
    } else login();
  };
  $("#refresh").onclick = () => sync(true);
  window.addEventListener("focus", () => sync());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) sync();
  });
  setInterval(() => {
    if (!document.hidden) sync();
  }, 30000);
  $("#theme").onclick = () => {
    document.body.classList.toggle("dark");
    save("dark", document.body.classList.contains("dark"));
  };
  if (read("dark", false)) document.body.classList.add("dark");
  $("#search").oninput = (e) => {
    query = e.target.value;
    current = null;
    view = "home";
    render();
  };
  for (let q of ["boisson 33cl", "four", "Uber Eats", "GLS", "fermeture"])
    $("#quick").append(
      button(q, () => {
        query = q;
        view = "home";
        current = null;
        $("#search").value = q;
        render();
      }),
    );
  $("#closeDialog").onclick = $("#cancel").onclick = cancelDialog;
  $("#dialog").oncancel = (e) => {
    e.preventDefault();
    cancelDialog();
  };
  document.addEventListener("keydown", (e) => {
    if (
      e.key === "/" &&
      view === "manage" &&
      !$("#dialog").open &&
      !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)
    ) {
      e.preventDefault();
      $(".desk-filter input")?.focus();
      return;
    }
    if (
      e.key === "/" &&
      !["INPUT", "TEXTAREA", "SELECT"].includes(
        document.activeElement.tagName,
      ) &&
      !$("#dialog").open
    ) {
      e.preventDefault();
      go("home");
      $("#search").focus();
    }
  });
  function openFromHash() {
    if (location.hash) {
      try {
        open(decodeURIComponent(location.hash.slice(1)));
      } catch {}
    }
  }
  load().then(openFromHash);
})();
