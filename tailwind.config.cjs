module.exports = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: { extend: {} },
  corePlugins: {
    preflight: false, // <-- important
  },
  plugins: [],
};