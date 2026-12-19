import fs from 'node:fs'
import ts from 'typescript'

function declarations(file, names) {
  const text = fs.readFileSync(`.reference/source/buffs/${file}.ts`, 'utf8')
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  return names.map(name => {
    const node = source.statements.find(node => node.name?.text === name)
    if (!node) throw new Error(`Missing ${name}`)
    return node.getText(source)
  }).join('\n')
}
const noticeKey = 'const noticeKey = (notice) => notice.taskKey ?? `${notice.id}:${notice.timerSource ? notice.timerSource + ":" : ""}${notice.cycle}:${notice.kind}`'
const queue = declarations('reminders', ['BuffSpeechQueue']).replace('readonly player = new BuffSpeechPlayer()', 'readonly player: HostSpeechPlayer')
const helpers = declarations('types', ['usesCustomAudio', 'customAudioField', 'activeCustomAudioId'])
const voices = declarations('system-voices', ['voiceId', 'chineseVoiceKind', 'matchingVoices'])
const notices = declarations('speech-text', ['noticeText'])
const zh = fs.readFileSync('.reference/source/i18n/buffs.ts', 'utf8')
const message = name => { const match = zh.match(new RegExp(name + ": '([^']+)'")); if (!match) throw new Error(name); return match[1] }
const text = `import { observationFresh, reminderSettings, currentNotice, remainingUpperSeconds } from '../vision/maple-buff-rules.js'\nconst buffMessages = { 'zh-CN': ${JSON.stringify({ nearingNotice: message('nearingNotice'), missingNotice: message('missingNotice') })} }\nconst speechLocale = () => 'zh-CN'\n${helpers}\n${voices}\n${notices}\n${noticeKey}\n${queue}`
fs.writeFileSync('src/services/maple-buff-speech.js', '// Published fj.need.run BUFF speech queue and voice ordering. Host supplies playback and Chinese copy.\n' + ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText)
