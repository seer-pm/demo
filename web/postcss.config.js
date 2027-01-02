export default {
  plugins: {
    // The stylesheet names its own sources (src/styles/app.css), so `netlify dev` starting from the
    // repo root does not change what Tailwind scans.
    "@tailwindcss/postcss": {},
  },
};
