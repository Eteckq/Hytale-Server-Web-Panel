import modService from '../../services/ModService'

export default defineEventHandler(async (event) => {
    const { modFile } = await readBody<{ modFile: string }>(event)
    await modService.deleteMod(modFile)
    return { success: true }
})
