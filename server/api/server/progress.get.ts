import progressService from '~~/server/services/ProgressService'

export default defineEventHandler(() => progressService.getProgress())
