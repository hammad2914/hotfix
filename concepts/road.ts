import '@fontsource/barlow/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import { Incident } from '../src/game/incident'
import { levels } from '../src/game/levels'
import { road } from '../src/ui/road'

// A real outage from the game drives the red lanes and both numbers.
const incident = new Incident(levels.find((l) => l.stories.certificate)!, 'certificate', 3)
const $ = (id: string) => document.getElementById(id)!
const scene = road($('place') as HTMLCanvasElement, $('lights') as HTMLCanvasElement, 'dusk', 0.4)
const show = () => {
  scene.failing = incident.world.failing(45)
  $('failing').textContent = `${Math.round(scene.failing * 100)}%`
  $('lost').textContent = `$${Math.round(incident.lost).toLocaleString('en-US')}`
}
show()
setInterval(() => {
  if (document.hidden || incident.now > 3600) return
  if (!incident.step) incident.wait()
  incident.advance(1)
  show()
}, 1000)
