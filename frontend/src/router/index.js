/**
 * Vue Router 配置
 */

import { createRouter, createWebHistory } from 'vue-router'
import { productName } from '../config/brand.js'

const routes = [
  {
    path: '/',
    name: 'MainLayout',
    component: () => import('../components/layout/MainLayout.vue'),
    meta: { title: 'ROS 可视化工作台' }
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

router.afterEach(to => {
  document.title = to.meta.title ? `${productName} · ${to.meta.title}` : productName
})

export default router
