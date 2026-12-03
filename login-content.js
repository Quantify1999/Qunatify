/* ==========================================================
   QUANTIFY – LOGIN PAGE CONTENT FILE
   Edit ONLY this file to change text, quote, links, cards
   and testimonials. login.html reads everything from here.
   ========================================================== */
window.QX = {
  brand: "Quantify",

  // Top navigation (t = text, h = link)
  nav: [
    { t: "Free Tests",  h: "dashboard.html" },
    { t: "Test Series", h: "dashboard.html" },
    { t: "Leaderboard", h: "dashboard.html" }
  ],

  hero: {
    badge: "Online test series · SSC CGL · CHSL",
    title1: "Practice se",
    title2: "Selection tak",
    sub: "Attempt full-length and sectional tests in the real exam interface, track your accuracy and see where you stand on the leaderboard.",
    // ONE motivational quote – change freely
    quote: "Every test you attempt today is a seat you secure tomorrow.",
    quoteBy: "Team Quantify"
  },

  // Login card
  login: {
    title: "Welcome back",
    sub: "Login to continue your practice"
  },

  whyTitle: "Why Quantify",

  // Strip under the hero (icon: file | layers | trophy | clock)
  features: [
    { icon: "file",   t: "Real exam interface", d: "Question palette, live timer and per-question timing" },
    { icon: "clock",  t: "Pause & Resume",      d: "Stop mid-test and continue from where you left" },
    { icon: "trophy", t: "Leaderboard",         d: "See your rank right after submitting" },
    { icon: "layers", t: "Detailed solutions",  d: "Question-wise solutions with accuracy report" }
  ],

  // "Browse" cards (tests only – no batches)
  browse: {
    title: "Browse tests",
    sub: "Pick a test type and start practising",
    items: [
      { icon: "file",   t: "Free Tests",     h: "dashboard.html" },
      { icon: "layers", t: "Sectional Tests", h: "dashboard.html" },
      { icon: "clock",  t: "Full Mocks",      h: "dashboard.html" },
      { icon: "trophy", t: "Leaderboard",     h: "dashboard.html" }
    ]
  },

  // Images: use a link (https://...) or leave empty. Easier: use login-editor.html
  images: { logo: "", hero: "", bg: "", gallery: [] },

  // Real reviews come from your database (admin.html). Only the heading is edited here.
  reviews: {
    title: "Students kya kehte hain",
    sub: "Real feedback from Quantify students"
  },

  footer: "© Quantify · quantifyi.online · All rights reserved."
};
