import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages 的網址是 https://<帳號>.github.io/Europe-travel-map/
  base: '/Europe-travel-map/',
  test: {
    include: ['tests/**/*.test.js'],
  },
});
