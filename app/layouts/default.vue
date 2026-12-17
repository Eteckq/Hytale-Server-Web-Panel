<template>
    <div class="flex h-screen overflow-hidden">
        <aside class="flex flex-col w-16 md:w-60 shrink-0 border-r border-white/5 bg-[#0e131d]">
            <div class="flex items-center gap-3 px-3 md:px-5 h-16 border-b border-white/5">
                <img src="/logo-h.png" alt="Hytale Panel" class="w-9 h-9 object-contain">
                <div class="hidden md:block leading-tight">
                    <div class="font-semibold text-surface-0">Hytale Panel</div>
                    <div class="text-xs text-surface-500">Server manager</div>
                </div>
            </div>

            <nav class="flex-1 flex flex-col gap-1 p-2 md:p-3">
                <NuxtLink v-for="item in items" :key="item.to" :to="item.to" v-tooltip.right="item.label"
                    class="nav-link" :class="{ 'nav-link-active': isActive(item.to) }">
                    <i :class="item.icon" />
                    <span class="hidden md:inline">{{ item.label }}</span>
                </NuxtLink>
            </nav>

            <div class="p-2 md:p-3 border-t border-white/5">
                <button class="nav-link w-full" v-tooltip.right="'Log out'" @click="logout">
                    <i class="pi pi-sign-out" />
                    <span class="hidden md:inline">Log out</span>
                </button>
            </div>
        </aside>

        <main class="flex-1 overflow-y-auto">
            <div class="max-w-6xl mx-auto p-4 md:p-8">
                <slot />
            </div>
        </main>
    </div>
</template>

<script setup lang="ts">
const route = useRoute()
const authStore = useAuthStore()

const items = [
    { label: 'Dashboard', icon: 'pi pi-objects-column', to: '/' },
    { label: 'Mods', icon: 'pi pi-box', to: '/mods' },
    { label: 'Files', icon: 'pi pi-folder', to: '/files' },
    { label: 'Backups', icon: 'pi pi-history', to: '/backups' },
    { label: 'Settings', icon: 'pi pi-cog', to: '/settings' },
]

const isActive = (to: string) => to === '/' ? route.path === '/' : route.path.startsWith(to)

const logout = () => {
    authStore.logout()
    navigateTo('/unlock')
}
</script>

<style scoped>
.nav-link {
    @apply flex items-center justify-center md:justify-start gap-3 px-3 py-2.5 rounded-lg text-sm text-surface-400 transition-colors hover:bg-white/5 hover:text-surface-0;
}

.nav-link-active {
    @apply bg-sky-500/10 text-sky-300 hover:bg-sky-500/15 hover:text-sky-200;
}
</style>
