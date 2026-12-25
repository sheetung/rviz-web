/**
 * API 客户端服务
 * 提供与后端 API 的通信接口
 */

import axios from 'axios'
import { compactDisplay } from '../utils/pointCloudConfig.js'
import { apiBaseUrl } from '../utils/websocketUrl.js'

const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
})

// 响应拦截器
api.interceptors.response.use(
  (response) => {
    return response.data
  },
  (error) => {
    console.error('API Error:', error?.message || 'Unknown error')
    
    return Promise.reject(error)
  }
)

export const appApi = {
  getVersion: () => api.get('/version'),
  getSystemStatus: () => api.get('/system/status')
}

/**
 * CloudTrace config file API
 */
export const configApi = {
  listConfigs: () => api.get('/configs'),
  getConfig: (name, options) => api.get(`/configs/${encodeURIComponent(name)}`, options),
  saveConfig: (name, config) => api.post(
    `/configs/${encodeURIComponent(name)}`,
    { config: { ...config, displays: config.displays.map(compactDisplay) } }
  ),
  deleteConfig: (name) => api.delete(`/configs/${encodeURIComponent(name)}`)
}

/**
 * RTSP camera video API
 */
export const videoApi = {
  getStatus: () => api.get('/video/status'),
  createSession: (sourceUrl) => api.post(
    '/video/sessions',
    { source_url: sourceUrl },
    { timeout: 35000 }
  ),
  deleteSession: (sessionId, { keepalive = false } = {}) => {
    const url = `/video/sessions/${encodeURIComponent(sessionId)}`
    if (!keepalive) return api.delete(url)
    return fetch(api.getUri({ url }), { method: 'DELETE', keepalive, credentials: 'same-origin' })
  },
  getStreamUrl: (sessionId) => api.getUri({
    url: `/video/stream/${encodeURIComponent(sessionId)}`,
    params: { t: Date.now() }
  })
}

export default api
