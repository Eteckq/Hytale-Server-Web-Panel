import modBrowser from '~~/server/services/ModBrowserService'

export default defineEventHandler(() => modBrowser.listProviders())
