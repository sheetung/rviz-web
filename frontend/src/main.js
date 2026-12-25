/**
 * Vue.js 应用入口
 * CloudTrace ROS 可视化工作台
 */

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import 'element-plus/es/components/message/style/css'

import App from './App.vue'
import router from './router'
import { configApi } from './services/api'
import { loadStartupWorkspace } from './utils/startupConfig'

const startup = await loadStartupWorkspace(name => configApi.getConfig(name, { timeout: 3000 }))
document.documentElement.dataset.theme = startup.data?.config?.appearance?.theme === 'light' ? 'light' : 'dark'
document.documentElement.classList.remove('theme-loading')
const app = createApp(App)
app.provide('startupWorkspace', startup)

// 状态管理
app.use(createPinia())

// 路由
app.use(router)

app.mount('#app')
