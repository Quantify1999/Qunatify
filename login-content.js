/* ==========================================================
   QUANTIFY – LOGIN PAGE CONTENT FILE
   Edit ONLY this file to change text, quote, links, cards
   and testimonials. login.html reads everything from here.
   ========================================================== */
window.QX = {
  brand: "Quantify",

  // Top navigation (t = text, h = link)
  nav: [
    { t: "Free Tests",  h: "index.html" },
    { t: "Test Series", h: "index.html" },
    { t: "Leaderboard", h: "index.html" }
  ],

  hero: {
    badge: "Maths sectional tests · SSC CGL · CHSL",
    title1: "Practice se",
    title2: "Selection tak",
    sub: "Attempt sectional maths tests in the real exam interface, track your accuracy and see where you stand on the leaderboard.",
    // ONE motivational quote – change freely
    quote: "Every test you attempt today is a seat you secure tomorrow.",
    quoteBy: "Team Quantify"
  },

  // Login card
  login: {
    title: "Welcome back",
    sub: "Login to continue your practice"
  },

  // Strip under the hero (icon: file | layers | trophy | clock)
  features: [
    { icon: "file",   t: "Real exam interface", d: "Same layout as the actual SSC CBT" },
    { icon: "clock",  t: "Pause & resume",      d: "Continue a test exactly where you left" },
    { icon: "trophy", t: "Live leaderboard",    d: "Compare your score with other aspirants" },
    { icon: "layers", t: "Sectional tests",     d: "Topic-wise maths practice" }
  ],

  // "Browse" cards (tests only – no batches)
  browse: {
    title: "Browse tests",
    sub: "Pick a test type and start practising",
    items: [
      { icon: "file",   t: "Free Tests",     h: "index.html" },
      { icon: "layers", t: "Sectional Tests", h: "index.html" },
      { icon: "clock",  t: "Full Mocks",      h: "index.html" },
      { icon: "trophy", t: "Leaderboard",     h: "index.html" }
    ]
  },

  // Testimonials scroll automatically. !! These are SAMPLE entries –
  // replace n (name), e (exam) and t (review) with real student reviews.
  testimonials: {
    title: "What our students say",
    sub: "Aspirants practising on Quantify",
    items: [
      { n: "Aspirant A", e: "SSC CGL",  t: "The exam interface feels exactly like the real CBT. Pause and resume helped me finish full sectionals without losing my place." },
      { n: "Aspirant B", e: "SSC CHSL", t: "Topic-wise tests showed my weak chapters quickly. My accuracy in maths went up steadily after two weeks of daily tests." },
      { n: "Aspirant C", e: "SSC CGL",  t: "The leaderboard keeps me honest. Seeing my rank after every test pushes me to attempt one more set each day." },
      { n: "Aspirant D", e: "SSC CHSL", t: "Clean, simple and no distractions. I just log in, pick a test and practise." },
      { n: "Aspirant E", e: "SSC CGL",  t: "Questions are at exam level and the solutions are easy to follow. Best place for focused maths practice." },
      { n: "Aspirant F", e: "SSC CGL",  t: "Free test convinced me in one attempt. I now give a sectional every morning before work." }
    ]
  },

  footer: "© Quantify · quantifyi.online · All rights reserved."
};
