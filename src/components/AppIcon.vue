<script setup lang="ts">
defineProps<{
  name: string
  size?: number | string
  strokeWidth?: number | string
}>()
</script>

<template>
  <svg
    class="app-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :style="{ width: `${size ?? 24}px`, height: `${size ?? 24}px` }"
    :stroke-width="strokeWidth ?? 1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <g v-if="name === 'search'">
      <circle cx="11" cy="11" r="7" />
      <path d="m16.5 16.5 4.5 4.5" />
    </g>
    <g v-else-if="name === 'monitor'">
      <rect x="2.5" y="4" width="19" height="12.5" rx="2" />
      <path d="M8 20h8M12 16.5V20" />
    </g>
    <g v-else-if="name === 'laptop'">
      <rect x="4" y="5" width="16" height="11" rx="1.5" />
      <path d="M2 19h20" />
    </g>
    <path v-else-if="name === 'chevron-down'" d="m6 9 6 6 6-6" />
    <path v-else-if="name === 'chevron-up'" d="m6 15 6-6 6 6" />
    <path v-else-if="name === 'chevron-left'" d="m15 6-6 6 6 6" />
    <path v-else-if="name === 'chevron-right'" d="m9 6 6 6-6 6" />
    <path v-else-if="name === 'arrow-left'" d="M19 12H5m6 6-6-6 6-6" />
    <path v-else-if="name === 'plus'" d="M12 5v14M5 12h14" />
    <path v-else-if="name === 'x'" d="m6 6 12 12M18 6 6 18" />
    <g v-else-if="name === 'more'">
      <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </g>
    <path
      v-else-if="name === 'folder'"
      d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"
    />
    <g v-else-if="name === 'user'">
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5" />
    </g>
    <g v-else-if="name === 'sliders'">
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </g>
    <g v-else-if="name === 'palette'">
      <path
        d="M12 3a9 9 0 1 0 0 18h1.5a1.5 1.5 0 0 0 0-3H13a2 2 0 0 1 0-4h3a5 5 0 0 0 5-5c0-3.3-4-6-9-6z"
      />
      <circle cx="7.5" cy="10" r="1" />
      <circle cx="10" cy="6.5" r="1" />
      <circle cx="14.5" cy="6.5" r="1" />
    </g>
    <g v-else-if="name === 'info'">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 7.5v.5" />
    </g>
    <g v-else-if="name === 'logout'">
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <path d="m10 16-4-4 4-4M6 12h9" />
    </g>
    <g v-else-if="name === 'terminal'">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m7 9 3 3-3 3M13 16h4" />
    </g>
    <path v-else-if="name === 'check'" d="m5 12 5 5 9-10" />
    <g v-else-if="name === 'file'">
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v5h4" />
    </g>
    <rect v-else-if="name === 'stop'" x="7" y="7" width="10" height="10" rx="2" />
    <path v-else-if="name === 'arrow-up'" d="M12 19V5m-6 6 6-6 6 6" />
    <path
      v-else-if="name === 'message'"
      d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5l-2 2v-9.5A8.5 8.5 0 0 1 11.5 4h1A8.5 8.5 0 0 1 21 12.5z"
    />
    <g v-else-if="name === 'grid'">
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
    </g>
    <g v-else-if="name === 'team'">
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19c0-3 2.5-4.8 5.5-4.8s5.5 1.8 5.5 4.8" />
      <path d="M16 5.5a3 3 0 0 1 0 5.8M17.5 14.5c1.8.5 3 2 3 4.5" />
    </g>
    <g v-else-if="name === 'git'">
      <circle cx="6.5" cy="6" r="2" />
      <circle cx="17.5" cy="6" r="2" />
      <circle cx="6.5" cy="18" r="2" />
      <path d="M6.5 8v8M8.5 6h6a3 3 0 0 1 3 3v3" />
    </g>
    <g v-else-if="name === 'alert'">
      <path d="M12 4 3 20h18L12 4z" />
      <path d="M12 9v5M12 17v.5" />
    </g>
    <path v-else-if="name === 'signal'" d="M4 19v-3M9 19v-6M14 19v-9M19 19V5" />
    <path
      v-else-if="name === 'wifi'"
      d="M4 9.5a12 12 0 0 1 16 0M7.5 13a7 7 0 0 1 9 0M10.8 16.3a2.3 2.3 0 0 1 2.4 0"
    />
    <g v-else-if="name === 'battery'">
      <rect x="3" y="7" width="15" height="10" rx="2.5" />
      <path d="M20 10v4" />
      <rect x="5" y="9" width="9" height="6" rx="1" fill="currentColor" stroke="none" />
    </g>
  </svg>
</template>

<style scoped>
.app-icon {
  display: block;
  flex: none;
}
</style>
