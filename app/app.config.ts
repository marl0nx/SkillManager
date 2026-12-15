/**
 * Nuxt UI theme. Colors are custom scales from app/assets/css/main.css
 * (bone, ink, umber, moss, ochre), never Tailwind's default palettes.
 */
export default defineAppConfig({
  ui: {
    colors: {
      primary: 'umber',
      secondary: 'moss',
      success: 'moss',
      info: 'ink',
      warning: 'ochre',
      error: 'umber',
      neutral: 'bone'
    },
    icons: {
      search: 'i-lucide-search',
      close: 'i-lucide-x'
    }
  }
})
