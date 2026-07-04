(() => {
  const codeB = `
    b a a a b d c d a d d a d a c a b d a b d b a a d a c d c d
    b a c a b a c d a a,b a c a b b b d a d c c d c a c d c b b b
    c c d d c a d c a d d d d d c b d b b b b c d c a d c d a d
    d b b b a a a b b c a d a c c c b c c d d c a c c d a d d c
    c d c b d c b d c d c * b b c a a a a d a c d a a c a d c c
    b a a a c c b d c a a a c b a b d c b a c a b d d c d c c c
  `.trim().split(/\s+/);

  if (codeB.length !== 180 || !window.TEST_DATA?.questions) {
    throw new Error("The MDCAT 2024 Code B answer key could not be loaded.");
  }

  const acceptedOptions = (value) => {
    if (value === "*") return [0, 1, 2, 3];
    const options = value.split(",").map((letter) => letter.charCodeAt(0) - 97);
    return options.length === 1 ? options[0] : options;
  };

  window.TEST_DATA.questions.forEach((question, index) => {
    question.correct = acceptedOptions(codeB[index]);
    question.explanation = "Scored using the official KMU-MDCAT 2024 Code B answer key.";
  });
})();
