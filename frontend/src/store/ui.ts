import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface Ui {
  theme: 'light' | 'dark'
  collapsed: boolean
  setTheme: (theme: 'light' | 'dark') => void
  toggleSidebar: () => void
}

/** Choices that belong to this browser. Everything else lives on the server. */
export const useUi = create<Ui>()(persist((set) => ({
  theme: 'light',
  collapsed: false,
  setTheme: (theme) => { document.documentElement.classList.toggle('dark', theme === 'dark'); set({ theme }) },
  toggleSidebar: () => set((s) => ({ collapsed: !s.collapsed })),
}), { name: 'relay-ui', skipHydration: true }))
