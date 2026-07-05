(() => {
  const test = window.TEST_DATA;
  const paper = { serialNumber: "BIO03-2407", code: "B" };
  const letters = ["A", "B", "C", "D"];
  const answers = new Array(test.questions.length).fill(null);
  const omrMarks = new Array(180).fill(null);
  const rollBubbleDigits = new Array(7).fill(null);
  const STORAGE_KEY = `mdcatemy-attempt-${test.title}`;
  const state = { startedAt: null, endsAt: null, timerId: null, timerStarted: false, submitted: false, zoom: 1, highlights: [], highlightData: [], ink: [], tool: "select", feedback: true, strict: false, integrityEvents: 0, announced: [], saveTimer: null };
  const tourSteps = [
    { target: ".mdcat-paper-header", title: "Read the paper details", body: "The question-paper serial number and paper code are printed here. Copy both onto the OMR while the timer is running." },
    { target: ".question-line", title: "Highlight while you read", body: "Drag across any question or option text. Your selection is automatically marked yellow, just like using a highlighter." },
    { target: ".roll-card", title: "Fill your roll number", body: "Write one digit in each top box, then press and hold the matching bubble in every column for one second. The seven bubbles must be marked manually." },
    { target: ".identity-fields", title: "Complete your identity fields", body: "Enter your name, written roll number, father's name, test center, test city and CNIC/Form B directly on these OMR lines." },
    { target: ".paper-code-card", title: "Mark the paper code", body: "Find the code printed on the question paper, then select its matching OMR bubble. This mark locks permanently." },
    { target: ".omr-row[data-row=\"1\"]", title: "Record each answer", body: "For every MCQ, press and hold A, B, C or D for one second. The circular fill animation confirms your permanent answer." },
  ];
  let tourIndex = 0;
  const $ = (id) => document.getElementById(id);

  $("setupCount").textContent = test.questions.length;
  $("setupDuration").textContent = `${test.durationMinutes} min`;
  $("testTitle").textContent = test.title;
  $("pageIndicator").textContent = `${test.questions.length} questions`;

  function renderPaper() {
    const pageSize = 10;
    const pageCount = Math.ceil(test.questions.length / pageSize);
    const pages = Array.from({ length: pageCount }, (_, pageIndex) => {
      const questions = test.questions.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize);
      const blocks = questions.map((q) => `
        <section class="question-block" data-question="${q.number}">
          <p class="question-line"><span class="question-number">${q.number}.</span>${escapeHtml(q.question)}</p>
          <div class="paper-options">${q.options.map((option, i) => `<span><b>${letters[i].toLowerCase()}.</b> ${escapeHtml(option)}</span>`).join("")}</div>
        </section>`).join("");
      return `<section class="paper-page" data-page="${pageIndex}">
        <header class="mdcat-paper-header"><div class="paper-emblem">M</div><h1>MDCATEMY - MDCAT 2026</h1><div class="paper-code-heading">CODE: ${paper.code}<small>S/N ${paper.serialNumber}</small></div></header>
        ${pageIndex === 0 ? `<div class="mdcat-paper-meta"><b>MCQs: ${test.questions.length}</b><b>Time: ${test.durationMinutes} minutes</b><b>No Negative Marking</b></div><h2>BIOLOGY</h2>` : ""}
        <div class="paper-columns">${blocks}</div>
        <footer>Page ${pageIndex + 1} of ${pageCount}</footer>
        <canvas class="ink-canvas" data-page="${pageIndex}" aria-label="Pen annotations for page ${pageIndex + 1}"></canvas>
      </section>`;
    }).join("");
    $("questionPaper").innerHTML = pages;
  }

  function renderOMR() {
    const columns = [];
    for (let start = 1; start <= 180; start += 45) {
      const rows = Array.from({ length: 45 }, (_, index) => start + index);
      columns.push(`<div class="omr-column">${rows.map((number) => `
        <div class="omr-row" data-row="${number}"><span class="omr-number">${number}</span>${letters.map((letter, option) => `<button class="bubble" data-question="${number}" data-option="${option}" aria-label="Question ${number}, option ${letter}"><span>${letter}</span></button>`).join("")}</div>`).join("")}</div>`);
    }
    $("omrGrid").innerHTML = columns.join("");
    document.querySelectorAll(".bubble").forEach(bindBubble);
    renderRollMatrix();
    $("sheetTest").value = test.title.toUpperCase();
    $("sheetRoll").addEventListener("input", (event) => { event.target.value = event.target.value.replace(/\D/g, "").slice(0, 7); });
    document.querySelectorAll(".paper-code-card button").forEach((button) => button.addEventListener("click", () => lockPaperCode(button)));
  }

  function setupInkCanvases() {
    document.querySelectorAll(".ink-canvas").forEach((canvas) => {
      resizeInkCanvas(canvas);
      canvas.addEventListener("pointerdown", beginInkStroke);
      canvas.addEventListener("pointermove", continueInkStroke);
      canvas.addEventListener("pointerup", endInkStroke);
      canvas.addEventListener("pointercancel", endInkStroke);
    });
  }

  function resizeInkCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * ratio));
    canvas.height = Math.max(1, Math.round(rect.height * ratio));
    drawInkPage(Number(canvas.dataset.page));
  }

  function inkPoint(event, canvas) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  }

  function beginInkStroke(event) {
    if (state.tool !== "pen" || state.submitted) return;
    event.preventDefault();
    const canvas = event.currentTarget;
    canvas.setPointerCapture?.(event.pointerId);
    const page = Number(canvas.dataset.page);
    state.ink.push({ page, points: [inkPoint(event, canvas)] });
    state.activeStroke = state.ink.length - 1;
    feedback("pen");
  }

  function continueInkStroke(event) {
    if (state.activeStroke === undefined || state.tool !== "pen") return;
    event.preventDefault();
    const stroke = state.ink[state.activeStroke];
    if (!stroke || stroke.page !== Number(event.currentTarget.dataset.page)) return;
    stroke.points.push(inkPoint(event, event.currentTarget));
    drawInkPage(stroke.page);
  }

  function endInkStroke(event) {
    if (state.activeStroke === undefined) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    state.activeStroke = undefined;
    scheduleSave();
  }

  function drawInkPage(page) {
    const canvas = document.querySelector(`.ink-canvas[data-page="${page}"]`);
    if (!canvas) return;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#174c91";
    context.lineWidth = Math.max(2, canvas.width / 390);
    context.lineCap = "round";
    context.lineJoin = "round";
    state.ink.filter((stroke) => stroke.page === page).forEach((stroke) => {
      if (!stroke.points.length) return;
      context.beginPath();
      stroke.points.forEach((point, index) => {
        const x = point.x * canvas.width;
        const y = point.y * canvas.height;
        if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
      });
      if (stroke.points.length === 1) context.lineTo(stroke.points[0].x * canvas.width + .1, stroke.points[0].y * canvas.height + .1);
      context.stroke();
    });
  }

  function setTool(tool) {
    state.tool = tool;
    $("questionPaper").classList.toggle("pen-active", tool === "pen");
    [["selectTool", "select"], ["penTool", "pen"]].forEach(([id, name]) => {
      $(id).classList.toggle("active", tool === name);
      $(id).setAttribute("aria-pressed", String(tool === name));
    });
    showToast(tool === "pen" ? "Pen ready — write, underline or circle on the paper" : "Select text to highlight it");
  }

  function undoInk() {
    const page = currentPaperPage();
    const index = state.ink.map((stroke) => stroke.page).lastIndexOf(page);
    if (index < 0) return showToast("No pen marks on this page");
    state.ink.splice(index, 1);
    drawInkPage(page);
    scheduleSave();
  }

  function bindBubble(bubble) {
    let holdTimer = null;
    const cancel = () => { clearTimeout(holdTimer); holdTimer = null; bubble.classList.remove("holding"); };
    bubble.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      const question = Number(bubble.dataset.question) - 1;
      if (omrMarks[question] !== null || state.submitted) return;
      bubble.setPointerCapture?.(event.pointerId);
      bubble.classList.add("holding");
      holdTimer = setTimeout(() => lockAnswer(bubble), 1000);
    });
    bubble.addEventListener("pointermove", (event) => {
      if (!holdTimer) return;
      const rect = bubble.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) cancel();
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((name) => bubble.addEventListener(name, cancel));
    bubble.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  function lockAnswer(bubble) {
    const qIndex = Number(bubble.dataset.question) - 1;
    if (omrMarks[qIndex] !== null) return;
    omrMarks[qIndex] = Number(bubble.dataset.option);
    if (qIndex < answers.length) answers[qIndex] = omrMarks[qIndex];
    const row = bubble.closest(".omr-row");
    row.querySelectorAll(".bubble").forEach((item) => {
      item.classList.remove("holding");
      item.classList.add("row-locked");
      item.disabled = true;
    });
    bubble.classList.add("locked");
    bubble.classList.remove("row-locked");
    feedback("bubble");
    scheduleSave();
  }

  function startTest() {
    localStorage.removeItem(STORAGE_KEY);
    state.feedback = $("feedbackToggle").checked;
    state.strict = $("strictToggle").checked;
    if (state.strict) enterFullscreen();
    $("setup").classList.add("hidden");
    $("exam").classList.remove("hidden");
    $("timer").textContent = formatClock(test.durationMinutes * 60);
    requestAnimationFrame(() => {
      document.querySelectorAll(".ink-canvas").forEach(resizeInkCanvas);
      window.matchMedia("(max-width: 700px)").matches ? beginTimer() : startTour();
    });
  }

  function setMobileOmr(open) {
    scheduleSave();
    document.body.classList.toggle("mobile-omr-open", open);
    $("mobileOmrButton").setAttribute("aria-expanded", String(open));
    $("omrPanel").setAttribute("aria-hidden", String(!open));
    if (open) requestAnimationFrame(() => $("mobileOmrClose").focus());
    else $("mobileOmrButton").focus();
  }

  function attemptData() {
    const fields = {};
    document.querySelectorAll(".identity-fields input, .roll-digit-input").forEach((input) => { fields[input.id || `roll-${input.dataset.column}`] = input.value; });
    return { version: 2, startedAt: state.startedAt, endsAt: state.endsAt, answers, omrMarks, rollBubbleDigits, highlightData: state.highlightData, ink: state.ink, zoom: state.zoom, feedback: state.feedback, strict: state.strict, integrityEvents: state.integrityEvents, announced: state.announced, paperScroll: $("paperViewport").scrollTop, omrScroll: document.querySelector(".omr-viewport").scrollTop, fields, paperCode: document.querySelector(".paper-code-card button.locked")?.dataset.code || "" };
  }

  function scheduleSave() {
    if (!state.timerStarted || state.submitted) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(attemptData())), 180);
  }

  function resumeAttempt() {
    const saved = readSavedAttempt();
    if (!saved) return;
    state.startedAt = saved.startedAt;
    state.endsAt = saved.endsAt;
    state.timerStarted = true;
    state.feedback = saved.feedback !== false;
    state.strict = Boolean(saved.strict);
    state.integrityEvents = saved.integrityEvents || 0;
    state.announced = saved.announced || [];
    state.zoom = saved.zoom || 1;
    state.highlightData = saved.highlightData || [];
    state.ink = saved.ink || [];
    answers.splice(0, answers.length, ...(saved.answers || []));
    omrMarks.splice(0, omrMarks.length, ...(saved.omrMarks || []));
    rollBubbleDigits.splice(0, rollBubbleDigits.length, ...(saved.rollBubbleDigits || []));
    $("setup").classList.add("hidden");
    $("exam").classList.remove("hidden");
    $("questionPaper").style.zoom = state.zoom;
    $("zoomValue").textContent = `${Math.round(state.zoom * 100)}%`;
    restoreMarkedControls(saved);
    restoreHighlights();
    document.querySelectorAll(".ink-canvas").forEach(resizeInkCanvas);
    requestAnimationFrame(() => {
      $("paperViewport").scrollTop = saved.paperScroll || 0;
      document.querySelector(".omr-viewport").scrollTop = saved.omrScroll || 0;
      updatePaperPage();
    });
    if (state.strict) enterFullscreen();
    updateTimer();
    state.timerId = setInterval(updateTimer, 1000);
    showToast("Saved attempt restored — the timer continued while you were away");
  }

  function readSavedAttempt() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return saved?.endsAt > Date.now() ? saved : null;
    } catch { return null; }
  }

  function restoreMarkedControls(saved) {
    (saved.omrMarks || []).forEach((option, index) => {
      if (option === null) return;
      const row = document.querySelector(`.omr-row[data-row="${index + 1}"]`);
      row?.querySelectorAll(".bubble").forEach((item) => { item.classList.add("row-locked"); item.disabled = true; });
      const marked = row?.querySelector(`.bubble[data-option="${option}"]`);
      marked?.classList.add("locked"); marked?.classList.remove("row-locked");
    });
    (saved.rollBubbleDigits || []).forEach((digit, column) => {
      if (digit === null) return;
      document.querySelectorAll(`.roll-bubble[data-column="${column}"]`).forEach((item) => { item.disabled = true; item.classList.add("row-locked"); });
      const marked = document.querySelector(`.roll-bubble[data-column="${column}"][data-digit="${digit}"]`);
      marked?.classList.add("locked"); marked?.classList.remove("row-locked");
    });
    if (saved.paperCode) {
      document.querySelectorAll(".paper-code-card button").forEach((item) => { item.disabled = true; item.classList.add("row-locked"); });
      const code = document.querySelector(`.paper-code-card button[data-code="${saved.paperCode}"]`);
      code?.classList.add("locked"); code?.classList.remove("row-locked");
    }
    Object.entries(saved.fields || {}).forEach(([id, value]) => {
      const input = id.startsWith("roll-") ? document.querySelector(`.roll-digit-input[data-column="${id.slice(5)}"]`) : $(id);
      if (input) input.value = value;
    });
  }

  function beginTimer() {
    if (state.timerStarted) return;
    state.timerStarted = true;
    state.startedAt = Date.now();
    state.endsAt = state.startedAt + test.durationMinutes * 60 * 1000;
    updateTimer();
    state.timerId = setInterval(updateTimer, 1000);
    scheduleSave();
  }

  function startTour() {
    tourIndex = 0;
    $("tourLayer").classList.remove("hidden");
    showTourStep();
  }

  function showTourStep() {
    const step = tourSteps[tourIndex];
    const target = document.querySelector(step.target);
    if (!target) return finishTour();
    target.scrollIntoView({ block: "center", inline: "center" });
    $("tourStepLabel").textContent = `STEP ${tourIndex + 1} OF ${tourSteps.length}`;
    $("tourTitle").textContent = step.title;
    $("tourBody").textContent = step.body;
    $("tourBack").disabled = tourIndex === 0;
    $("tourNext").textContent = tourIndex === tourSteps.length - 1 ? "Start test" : "Next";
    $("tourDots").innerHTML = tourSteps.map((_, index) => `<i class="${index === tourIndex ? "active" : ""}"></i>`).join("");
    requestAnimationFrame(positionTourSpotlight);
  }

  function positionTourSpotlight() {
    if ($("tourLayer").classList.contains("hidden")) return;
    const target = document.querySelector(tourSteps[tourIndex].target);
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const pad = 7;
    Object.assign($("tourSpotlight").style, {
      left: `${Math.max(5, rect.left - pad)}px`,
      top: `${Math.max(5, rect.top - pad)}px`,
      width: `${Math.min(window.innerWidth - 10, rect.width + pad * 2)}px`,
      height: `${Math.min(window.innerHeight - 10, rect.height + pad * 2)}px`,
    });
  }

  function finishTour() {
    $("tourLayer").classList.add("hidden");
    $("paperViewport").scrollTop = 0;
    document.querySelector(".omr-viewport").scrollTop = 0;
    beginTimer();
  }

  function updateTimer() {
    const seconds = Math.max(0, Math.ceil((state.endsAt - Date.now()) / 1000));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    $("timer").textContent = [hours, minutes, secs].map((value) => String(value).padStart(2, "0")).join(":");
    $("timer").parentElement.classList.toggle("warning", seconds <= 300);
    [[1800, "30 minutes remaining"], [900, "15 minutes remaining"], [300, "5 minutes remaining"]].forEach(([at, message]) => {
      if (seconds <= at && !state.announced.includes(at)) {
        state.announced.push(at);
        showToast(message);
        feedback("announcement");
        scheduleSave();
      }
    });
    if (seconds <= 0) submitTest(true);
  }

  function requestSubmit() {
    $("dialogMessage").textContent = "Any unanswered questions will be recorded as blank. Your submission cannot be changed.";
    $("submitDialog").showModal();
  }

  function submitTest(automatic = false) {
    if (state.submitted) return;
    state.submitted = true;
    state.candidateRecord = {
      name: $("candidateDisplay").value.trim(),
      writtenRollNumber: $("sheetRoll").value.trim(),
      bubbledRollNumber: rollBubbleDigits.map((digit) => digit === null ? "" : String(digit)).join(""),
      serialNumber: $("sheetSerial").value.trim(),
      paperCode: document.querySelector(".paper-code-card button.locked")?.dataset.code || "",
    };
    clearInterval(state.timerId);
    localStorage.removeItem(STORAGE_KEY);
    document.body.classList.remove("mobile-omr-open");
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    $("submitDialog").close();
    $("exam").classList.add("hidden");
    renderResults(automatic);
    $("results").classList.remove("hidden");
    window.scrollTo(0, 0);
  }

  function renderResults(automatic) {
    const hasAnswerKey = test.questions.every((q) => Number.isInteger(q.correct) || (Array.isArray(q.correct) && q.correct.length));
    const isCorrect = (q, answer) => Array.isArray(q.correct) ? q.correct.includes(answer) : answer === q.correct;
    const correct = hasAnswerKey ? test.questions.filter((q, i) => isCorrect(q, answers[i])).length : null;
    const wrong = hasAnswerKey ? test.questions.filter((q, i) => answers[i] !== null && !isCorrect(q, answers[i])).length : null;
    const blank = answers.filter((answer) => answer === null).length;
    const percent = hasAnswerKey ? Math.round(correct / test.questions.length * 100) : null;
    const elapsed = Math.min(test.durationMinutes * 60, Math.round((Date.now() - state.startedAt) / 1000));
    const cards = test.questions.map((q, i) => {
      const status = answers[i] === null ? "blank" : hasAnswerKey ? (isCorrect(q, answers[i]) ? "correct" : "wrong") : "unscored";
      const selected = answers[i] === null ? "Not answered" : `${letters[answers[i]]}. ${escapeHtml(q.options[answers[i]])}`;
      const right = hasAnswerKey ? (Array.isArray(q.correct) ? q.correct.map((option) => `${letters[option]}. ${escapeHtml(q.options[option])}`).join(" / ") : `${letters[q.correct]}. ${escapeHtml(q.options[q.correct])}`) : "Answer key not included in the supplied paper";
      return `<article class="review-card ${status}" data-status="${status}"><div class="review-meta"><span>Question ${q.number}</span><span>·</span><span>${escapeHtml(q.topic)}</span><span class="status-pill">${status}</span></div><h3>${escapeHtml(q.question)}</h3><div class="answer-line"><b>Your answer</b><span>${selected}</span></div><div class="answer-line"><b>Correct answer</b><span>${right}</span></div><div class="explanation"><b>Explanation:</b> ${escapeHtml(q.explanation)}</div></article>`;
    }).join("");
    const score = hasAnswerKey ? `${correct} / ${test.questions.length} · ${percent}%` : "Pending official answer key";
    const scoreCards = hasAnswerKey ? `<div class="score-card"><span>Correct</span><strong>${correct}</strong></div><div class="score-card"><span>Incorrect</span><strong>${wrong}</strong></div>` : `<div class="score-card"><span>Attempted</span><strong>${test.questions.length - blank}</strong></div><div class="score-card"><span>Paper</span><strong>Version B</strong></div>`;
    const filters = hasAnswerKey ? `<button class="filter-button" data-filter="wrong">Incorrect</button><button class="filter-button" data-filter="correct">Correct</button>` : `<button class="filter-button" data-filter="unscored">Attempted</button>`;
    $("results").innerHTML = `<header class="results-hero"><div class="result-kicker">${automatic ? "TIME EXPIRED · AUTOMATICALLY SUBMITTED" : "TEST SUBMITTED"}</div><h1>${escapeHtml(test.title)} Results</h1><div class="score-grid"><div class="score-card primary"><span>Final score</span><strong>${score}</strong></div>${scoreCards}<div class="score-card"><span>Unanswered · Time</span><strong>${blank} · ${formatElapsed(elapsed)}</strong></div></div></header><main class="review-wrap"><div class="review-toolbar"><div><h2>Question review</h2><small>${hasAnswerKey ? "Read the explanation for every response." : "Your responses are saved; scoring requires the official answer key."}</small></div><div class="filters"><button class="filter-button active" data-filter="all">All</button>${filters}<button class="filter-button" data-filter="blank">Unanswered</button></div></div><div id="reviewList">${cards}</div></main>`;
    document.querySelectorAll(".filter-button").forEach((button) => button.addEventListener("click", () => filterResults(button)));
  }

  function filterResults(button) {
    document.querySelectorAll(".filter-button").forEach((item) => item.classList.toggle("active", item === button));
    document.querySelectorAll(".review-card").forEach((card) => card.classList.toggle("hidden", button.dataset.filter !== "all" && card.dataset.status !== button.dataset.filter));
  }

  function addHighlight() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !$("questionPaper").contains(selection.anchorNode) || !$("questionPaper").contains(selection.focusNode)) return;
    const range = selection.getRangeAt(0).cloneRange();
    const serialized = serializeRange(range);
    if (serialized) state.highlightData.push(serialized);
    if (window.CSS?.highlights) {
      state.highlights.push(range);
      CSS.highlights.set("student-marker", new Highlight(...state.highlights));
    } else {
      document.execCommand("hiliteColor", false, "#ffe66d");
    }
    selection.removeAllRanges();
    feedback("marker");
    scheduleSave();
  }

  function clearHighlights() {
    state.highlights = [];
    state.highlightData = [];
    CSS.highlights?.delete("student-marker");
    document.querySelectorAll("mark.student-highlight").forEach((mark) => mark.replaceWith(...mark.childNodes));
    scheduleSave();
  }

  function serializeRange(range) {
    const before = document.createRange();
    before.selectNodeContents($("questionPaper"));
    before.setEnd(range.startContainer, range.startOffset);
    return { start: before.toString().length, end: before.toString().length + range.toString().length };
  }

  function rangeFromOffsets(start, end) {
    const walker = document.createTreeWalker($("questionPaper"), NodeFilter.SHOW_TEXT);
    let offset = 0, startNode, startOffset, endNode, endOffset, node;
    while ((node = walker.nextNode())) {
      const next = offset + node.textContent.length;
      if (!startNode && start <= next) { startNode = node; startOffset = Math.max(0, start - offset); }
      if (end <= next) { endNode = node; endOffset = Math.max(0, end - offset); break; }
      offset = next;
    }
    if (!startNode || !endNode) return null;
    const range = document.createRange();
    range.setStart(startNode, startOffset); range.setEnd(endNode, endOffset);
    return range;
  }

  function restoreHighlights() {
    state.highlights = state.highlightData.map((item) => rangeFromOffsets(item.start, item.end)).filter(Boolean);
    if (window.CSS?.highlights && state.highlights.length) CSS.highlights.set("student-marker", new Highlight(...state.highlights));
  }

  function setZoom(delta) {
    state.zoom = Math.min(1.35, Math.max(.7, state.zoom + delta));
    $("questionPaper").style.zoom = state.zoom;
    $("zoomValue").textContent = `${Math.round(state.zoom * 100)}%`;
    requestAnimationFrame(() => document.querySelectorAll(".ink-canvas").forEach(resizeInkCanvas));
    scheduleSave();
  }

  function currentPaperPage() {
    const viewport = $("paperViewport");
    const pages = [...document.querySelectorAll(".paper-page")];
    const marker = viewport.getBoundingClientRect().top + 80;
    let page = 0;
    pages.forEach((item, index) => { if (item.getBoundingClientRect().top <= marker) page = index; });
    return page;
  }

  function updatePaperPage() {
    const page = currentPaperPage();
    const total = document.querySelectorAll(".paper-page").length;
    $("currentPage").textContent = `Page ${page + 1} of ${total}`;
    $("previousPage").disabled = page === 0;
    $("nextPage").disabled = page === total - 1;
    scheduleSave();
  }

  function goToPaperPage(delta) {
    const pages = document.querySelectorAll(".paper-page");
    const target = Math.min(pages.length - 1, Math.max(0, currentPaperPage() + delta));
    pages[target].scrollIntoView({ behavior: "smooth", block: "start" });
    feedback("page");
    setTimeout(updatePaperPage, 350);
  }

  function feedback(type) {
    if (!state.feedback) return;
    if (navigator.vibrate) navigator.vibrate(type === "announcement" ? [35, 40, 35] : type === "bubble" ? 35 : 12);
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      state.audio ||= new AudioContextClass();
      const oscillator = state.audio.createOscillator();
      const gain = state.audio.createGain();
      oscillator.type = type === "page" ? "triangle" : "sine";
      oscillator.frequency.value = type === "bubble" ? 105 : type === "announcement" ? 560 : type === "marker" ? 190 : 135;
      gain.gain.setValueAtTime(type === "announcement" ? .025 : .012, state.audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(.0001, state.audio.currentTime + (type === "announcement" ? .18 : .06));
      oscillator.connect(gain); gain.connect(state.audio.destination);
      oscillator.start(); oscillator.stop(state.audio.currentTime + (type === "announcement" ? .18 : .06));
    } catch {}
  }

  function showToast(message) {
    $("examToast").textContent = message;
    $("examToast").classList.add("show");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => $("examToast").classList.remove("show"), 2800);
  }

  function logIntegrityEvent(reason) {
    if (!state.strict || !state.timerStarted || state.submitted) return;
    state.integrityEvents += 1;
    showToast(`${reason} logged · ${state.integrityEvents} integrity event${state.integrityEvents === 1 ? "" : "s"}`);
    scheduleSave();
  }

  function formatElapsed(seconds) { return `${Math.floor(seconds / 60)}m ${seconds % 60}s`; }
  function formatClock(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return [hours, minutes, secs].map((value) => String(value).padStart(2, "0")).join(":");
  }
  function renderRollMatrix() {
    $("rollDigits").innerHTML = Array.from({ length: 7 }, (_, column) => `<input class="roll-digit-input" data-column="${column}" inputmode="numeric" maxlength="1" aria-label="Roll number digit ${column + 1}">`).join("");
    $("rollBubbles").innerHTML = Array.from({ length: 10 }, (_, digit) => `<div><b>${digit}</b>${Array.from({ length: 7 }, (_, column) => `<button class="roll-bubble" data-column="${column}" data-digit="${digit}" aria-label="Roll number column ${column + 1}, digit ${digit}"></button>`).join("")}</div>`).join("");
    document.querySelectorAll(".roll-digit-input").forEach((input) => input.addEventListener("input", (event) => { event.target.value = event.target.value.replace(/\D/g, "").slice(0, 1); }));
    document.querySelectorAll(".roll-bubble").forEach(bindRollBubble);
  }
  function bindRollBubble(bubble) {
    let holdTimer = null;
    const cancel = () => { clearTimeout(holdTimer); bubble.classList.remove("holding"); };
    bubble.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      const column = Number(bubble.dataset.column);
      if (rollBubbleDigits[column] !== null || state.submitted) return;
      bubble.classList.add("holding");
      holdTimer = setTimeout(() => lockRollBubble(bubble), 1000);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((name) => bubble.addEventListener(name, cancel));
  }
  function lockRollBubble(bubble) {
    const column = Number(bubble.dataset.column);
    if (rollBubbleDigits[column] !== null) return;
    rollBubbleDigits[column] = Number(bubble.dataset.digit);
    document.querySelectorAll(`.roll-bubble[data-column="${column}"]`).forEach((item) => { item.disabled = true; item.classList.add("row-locked"); item.classList.remove("holding"); });
    bubble.classList.add("locked");
    bubble.classList.remove("row-locked");
    feedback("bubble");
    scheduleSave();
  }
  function lockPaperCode(button) {
    if (document.querySelector(".paper-code-card button.locked")) return;
    document.querySelectorAll(".paper-code-card button").forEach((item) => { item.disabled = true; item.classList.add("row-locked"); });
    button.classList.add("locked");
    button.classList.remove("row-locked");
    feedback("bubble");
    scheduleSave();
  }
  function enterFullscreen() {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }
  function escapeHtml(value) { return String(value).replace(/[&<>'"]/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"})[char]); }

  renderPaper();
  renderOMR();
  setupInkCanvases();
  $("omrPanel").setAttribute("aria-hidden", String(window.matchMedia("(max-width: 700px)").matches));
  const savedAttempt = readSavedAttempt();
  if (savedAttempt) {
    $("resumeButton").classList.remove("hidden");
    $("resumeButton").textContent = `Resume saved attempt · ${formatClock(Math.ceil((savedAttempt.endsAt - Date.now()) / 1000))} left`;
  } else if (localStorage.getItem(STORAGE_KEY)) localStorage.removeItem(STORAGE_KEY);
  $("startButton").addEventListener("click", startTest);
  $("resumeButton").addEventListener("click", resumeAttempt);
  $("submitButton").addEventListener("click", requestSubmit);
  $("confirmSubmit").addEventListener("click", (event) => { event.preventDefault(); submitTest(false); });
  $("questionPaper").addEventListener("mouseup", addHighlight);
  $("questionPaper").addEventListener("touchend", () => setTimeout(addHighlight, 250), { passive: true });
  $("selectTool").addEventListener("click", () => setTool("select"));
  $("penTool").addEventListener("click", () => setTool("pen"));
  $("undoInk").addEventListener("click", undoInk);
  $("clearHighlights").addEventListener("click", clearHighlights);
  $("zoomIn").addEventListener("click", () => setZoom(.1));
  $("zoomOut").addEventListener("click", () => setZoom(-.1));
  $("tourNext").addEventListener("click", () => { if (tourIndex === tourSteps.length - 1) finishTour(); else { tourIndex += 1; showTourStep(); } });
  $("tourBack").addEventListener("click", () => { if (tourIndex > 0) { tourIndex -= 1; showTourStep(); } });
  $("tourSkip").addEventListener("click", finishTour);
  $("mobileOmrButton").addEventListener("click", () => setMobileOmr(true));
  $("mobileOmrClose").addEventListener("click", () => setMobileOmr(false));
  $("mobileOmrBackdrop").addEventListener("click", () => setMobileOmr(false));
  $("previousPage").addEventListener("click", () => goToPaperPage(-1));
  $("nextPage").addEventListener("click", () => goToPaperPage(1));
  $("paperViewport").addEventListener("scroll", updatePaperPage, { passive: true });
  document.querySelector(".omr-viewport").addEventListener("scroll", scheduleSave, { passive: true });
  document.querySelectorAll(".identity-fields input, .roll-digit-input").forEach((input) => input.addEventListener("input", scheduleSave));
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && document.body.classList.contains("mobile-omr-open")) setMobileOmr(false); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) logIntegrityEvent("App switch"); else if (state.strict && state.timerStarted && !state.submitted) enterFullscreen(); });
  document.addEventListener("fullscreenchange", () => { if (state.strict && state.timerStarted && !state.submitted && !document.fullscreenElement && !document.hidden) logIntegrityEvent("Fullscreen exit"); });
  document.addEventListener("copy", (event) => { if (state.strict && state.timerStarted && !state.submitted) { event.preventDefault(); showToast("Copying is disabled in Strict Simulation"); } });
  window.addEventListener("beforeunload", () => { if (state.timerStarted && !state.submitted) localStorage.setItem(STORAGE_KEY, JSON.stringify(attemptData())); });
  window.addEventListener("resize", () => { positionTourSpotlight(); document.querySelectorAll(".ink-canvas").forEach(resizeInkCanvas); updatePaperPage(); });
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
  updatePaperPage();
})();
