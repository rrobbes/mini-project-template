import { defineConfig } from 'vite';

// GitHub Pages sert le site sous /mini-project-template/ (nom du dépôt) :
// tous les chemins d'assets générés sont préfixés avec cette base.
export default defineConfig({
  base: '/mini-project-template/',
});
