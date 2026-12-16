import type { LevelDef } from '../types'
import { Devops1 } from './level1'
import { Devops2 } from './level2'
import { Devops3 } from './level3'

export const devops: LevelDef[] = [
  {
    id: 31,
    path: 'devops',
    step: 1,
    rank: 'Intern',
    headline: 'The servers keep restarting',
    alarm: 'Servers stop, start and stop again. Too few are running to take the orders.',
    teaser: 'One thing is wrong, and every server has it.',
    settle: 110,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [13, 50], tall: [50, 13] },
      { id: 'balancer', name: 'Load balancer', wide: [49, 50], tall: [50, 48] },
      { id: 'servers', name: 'Servers', wide: [85, 50], tall: [50, 85] },
    ],
    edges: [
      ['customers', 'balancer'],
      ['balancer', 'servers'],
    ],
    actions: [
      { id: 'rollback', label: 'Undo the last release', minutes: 3 },
      { id: 'logging', label: 'Turn off detailed logs', minutes: 3 },
      { id: 'check', label: 'Undo the health check change', minutes: 3 },
      { id: 'restart', label: 'Restart all servers', minutes: 2, again: true },
    ],
    causes: [
      { id: 'memory', label: 'The new release took more and more memory' },
      { id: 'disk', label: 'Log files filled up the disks' },
      { id: 'check', label: 'The health check stopped servers that were fine' },
      { id: 'rush', label: 'Far more customers than usual came at once' },
      { id: 'machines', label: 'The machines were broken' },
    ],
    stories: {
      memory: {
        title: 'The server that forgot to forget',
        happened:
          'The new release kept every menu in memory and never let one go. That is a [[memory leak]]. After less than a minute a server went over its limit, and the system stopped it on the spot. It started again, and the same thing happened.',
        clue: 'Memory climbed in a straight line until each stop. The servers’ own logs said nothing, because a server stopped this way gets no chance to write.',
        prevent: 'Watch memory after every release, and stop the rollout when it only goes up. Give every in-memory store a limit. More memory only makes the next crash come later.',
        proof: ['servers.graphs', 'servers.why'],
        par: 17000,
        hints: [
          'Find out how the servers stop. Do they crash, or does something stop them?',
          'The logs end without a goodbye. Look at what the servers use up.',
          'Memory goes up and never comes down. Since when?',
        ],
      },
      disk: {
        title: 'Death by diary',
        happened:
          'Somebody turned on detailed logs to look into one complaint, and left them on. Every server wrote down everything it did, until its disk was full a quarter of an hour later. A server that cannot write its log stops, and after a restart the disk is still full.',
        clue: 'The disk graph climbed to 100%, starting a good while before the alarm. The trouble began long before anybody noticed.',
        prevent: 'Set an alarm for disks at 80%. Let the system delete old logs by itself ([[log rotation]]), and make detailed logs switch off again after an hour.',
        proof: ['servers.graphs', 'servers.logs'],
        par: 23000,
        hints: [
          'Find out how the servers stop. Their own logs say something.',
          'The disks are full. What writes that much?',
          'The change that did this is older than the alarm.',
        ],
      },
      check: {
        title: 'Killed by the doctor',
        happened:
          'A [[health check]] asks each server “are you well?” and restarts those that do not answer in time. The time was cut from 5 seconds to 0.2. Our servers need 0.3, as they always have. So healthy servers were stopped, one after the other, every half minute.',
        clue: 'The servers did not crash. They were told to stop, while their memory and disks were fine.',
        prevent: 'Before you change a limit, look at the real numbers it will be measured against. Try it on one server first, and let a check warn you before it may stop anything.',
        proof: ['servers.why', 'servers.logs'],
        par: 19000,
        hints: [
          'Find out how the servers stop. Do they crash, or does something stop them?',
          'Nothing runs out on these servers. So who stops them?',
          'The servers are as fast as ever. The rule they have to meet is not the same.',
        ],
      },
    },
    guide: {
      variant: 'memory',
      steps: [
        { open: 'servers.graphs', say: 'The servers keep stopping. Find out what they run out of: open the lit clue below.' },
        { open: 'changes', say: 'Look at the memory. It climbs to its limit, the server stops, and it starts all over again. When did that begin? Open the recent changes.' },
        { fix: 'rollback', say: 'Release 112 keeps menus in memory, and it went live minutes before the alarm. Undo the release.' },
      ],
    },
    make: (v, s) => new Devops1(v, s),
  },
  {
    id: 32,
    path: 'devops',
    step: 2,
    rank: 'Junior',
    headline: 'Most orders fail, some go through',
    alarm: 'Two in three orders fail. Every machine says it is healthy, and none of them is busy.',
    teaser: 'Find out what the lucky orders have in common.',
    settle: 100,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [11, 50], tall: [50, 10] },
      { id: 'gateway', name: 'Gateways', wide: [39, 50], tall: [50, 38] },
      { id: 'app', name: 'App servers', wide: [68, 50], tall: [50, 66] },
      { id: 'db', name: 'Database', wide: [91, 50], tall: [50, 91] },
    ],
    edges: [
      ['customers', 'gateway'],
      ['gateway', 'app'],
      ['app', 'db'],
    ],
    actions: [
      { id: 'rollback', label: 'Undo the last release', minutes: 4 },
      { id: 'finish', label: 'Put the new release on all servers', minutes: 3 },
      { id: 'setting', label: 'Add the settings the new release needs', minutes: 3 },
      { id: 'password', label: 'Put the old database password back', minutes: 3 },
      { id: 'certificates', label: 'Renew the gateways’ certificates', minutes: 3 },
      { id: 'gateways', label: 'Restart the gateways', minutes: 2, again: true },
      { id: 'restart', label: 'Restart the app servers', minutes: 3, again: true },
      { id: 'servers', label: 'Add 3 more app servers', minutes: 4 },
    ],
    causes: [
      { id: 'certificate', label: 'The certificate on some gateways had ended' },
      { id: 'password', label: 'Some servers still used the old database password' },
      { id: 'setting', label: 'The new release missed a setting on the live system' },
      { id: 'network', label: 'The internet was down in part of the city' },
      { id: 'full', label: 'There were too few servers' },
    ],
    stories: {
      certificate: {
        title: 'Best before 19:38',
        happened:
          'A [[certificate]] proves to a customer’s phone that it is really talking to us. On two of the three gateways it had ended, so phones hung up at once. The job that renews certificates had stopped working weeks ago. Gateway 3 was replaced last month and had a fresh one.',
        clue: 'Nobody had changed anything. Customers connected, but two in three never sent an order, so the app servers saw only good ones.',
        prevent: 'Raise an alarm when a certificate has 20 days left, whatever the renewal job says. And watch the site from outside, the way a customer sees it.',
        proof: ['gateway.certificates', 'gateway.logs'],
        par: 15000,
        hints: [
          'Follow the orders from the left. How many get past the gateways?',
          'The customers hang up before they send anything. What do they not like?',
          'Nobody changed anything tonight. Some things end by themselves.',
        ],
      },
      password: {
        title: 'The old key',
        happened:
          'The database password was changed. A server reads its password only when it starts, so servers 1 to 4 kept trying the old one. Servers 5 and 6 were added a minute later, read the new one, and worked. Putting the old password back would only have swapped the lucky servers for the others.',
        clue: 'All servers ran the same release. The ones that worked had started after the password change.',
        prevent: 'Let the database accept the old and the new password side by side, restart the servers, and only then remove the old one. Engineers call this a [[password rotation|rotation]].',
        proof: ['db.logs', 'app.compare'],
        par: 17000,
        hints: [
          'Some servers work and others do not. Compare them.',
          'They all run the same release. What else is different?',
          'The good ones started last. What did they read that the others did not?',
        ],
      },
      setting: {
        title: 'It worked on the test system',
        happened:
          'Release 64 gets the tax from a new service and needs to know its address. Somebody had set that address on the test system and forgot the live one. The [[rollout]] was paused after 4 of 6 servers, so four failed every order and two still worked.',
        clue: 'Every failing server ran the new release, and every working one ran the old.',
        prevent: 'Let a server refuse to start when a setting is missing. Then the rollout stops at the first server, and customers never notice. Keep the list of settings next to the code.',
        proof: ['app.settings', 'app.logs', 'app.compare'],
        par: 16000,
        hints: [
          'Some servers work and others do not. Compare them.',
          'The failing ones run something the others do not.',
          'The release worked on the test system. What does that system have that the live one does not?',
        ],
      },
    },
    make: (v, s) => new Devops2(v, s),
  },
  {
    id: 33,
    path: 'devops',
    step: 3,
    rank: 'Engineer',
    headline: 'It fixes itself, then breaks again',
    alarm: 'Orders fail for a few minutes, recover without help, and fail again. This is the second time tonight.',
    teaser: 'In the quiet minutes, every fix looks like the right one.',
    settle: 110,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [10, 50], tall: [50, 9] },
      { id: 'balancer', name: 'Load balancer', wide: [39, 50], tall: [50, 36] },
      { id: 'centreA', name: 'Data centre A', wide: [68, 18], tall: [26, 66] },
      { id: 'centreB', name: 'Data centre B', wide: [68, 82], tall: [74, 66] },
      { id: 'scaler', name: 'Autoscaler', wide: [89, 50], tall: [50, 91] },
    ],
    edges: [
      ['customers', 'balancer'],
      ['balancer', 'centreA'],
      ['balancer', 'centreB'],
      ['scaler', 'centreA'],
      ['scaler', 'centreB'],
    ],
    actions: [
      { id: 'rollback', label: 'Undo the last release', minutes: 3 },
      { id: 'scaler', label: 'Undo the autoscaler change', minutes: 3 },
      { id: 'fixed', label: 'Switch the autoscaler off and run 8 servers', minutes: 5 },
      { id: 'job', label: 'Stop the job that packs old photos', minutes: 3 },
      { id: 'move', label: 'Move all servers to data centre A', minutes: 6 },
      { id: 'patient', label: 'Make the balancer give up on a data centre later', minutes: 3 },
      { id: 'restart', label: 'Restart all servers', minutes: 3, again: true },
    ],
    causes: [
      { id: 'scaler', label: 'The autoscaler kept removing servers that were still needed' },
      { id: 'job', label: 'A job ran far too often and took all the processors' },
      { id: 'link', label: 'The line to one data centre kept dropping' },
      { id: 'waves', label: 'Customers came in waves' },
      { id: 'button', label: 'The new release was broken' },
      { id: 'balancer', label: 'The load balancer was too slow' },
    ],
    stories: {
      scaler: {
        title: 'Hired, fired, hired, fired',
        happened:
          'The [[autoscaler]] adds servers when they are busy and removes them when they are not. After the change it removed them as soon as they had a minute to spare. The last one was overwhelmed, so it ordered new ones, which need 2 to 3 minutes to start. They came, it got quiet, and it removed them again.',
        clue: 'The number of servers went up and down in step with the failures, while the number of orders stayed flat.',
        prevent: 'Add servers quickly and remove them slowly. Never go below the number you need on a normal evening, and try out changes to the autoscaler under real load first.',
        proof: ['scaler.graphs', 'scaler.logs'],
        par: 14000,
        hints: [
          'Do not trust a quiet minute. Look at the failures over the last half hour.',
          'The orders are steady, so something on our side goes up and down.',
          'Count the servers during a good minute and during a bad one.',
        ],
      },
      job: {
        title: 'Every five minutes, on the dot',
        happened:
          'The job that packs old photos was meant to run at five past two every night. Somebody wrote the schedule the wrong way round, so it ran every five minutes. It takes all the processors for two and a half minutes, and the app got only scraps. A job on a timer is called a [[cron job]].',
        clue: 'The failures began at 19:35, 19:40 and 19:45. People and traffic are never that punctual. Only clocks are.',
        prevent: 'Run heavy jobs on machines of their own, or give them a limit on processor use. Have a tool say the schedule in words before you save it.',
        proof: ['centreA.work', 'centreB.work'],
        par: 11000,
        hints: [
          'Do not trust a quiet minute. Look at the failures over the last half hour.',
          'Note when each wave begins. Is there a pattern?',
          'Something runs on a timer. See what else is on those servers.',
        ],
      },
      link: {
        title: 'Half a company',
        happened:
          'We run in two data centres, so that one can fail. The line to B kept dropping. Each time the balancer did the right thing and sent everything to A. But A had only half of the servers and drowned. When the line came back, all was well until the next drop.',
        clue: 'During each wave, data centre B got no orders at all and A got twice as many. Nobody had changed anything.',
        prevent: 'Having a second [[data centre]] helps only if each one can carry everything alone. Switch one off on purpose now and then, on a quiet morning, to see if that is true.',
        proof: ['balancer.logs', 'balancer.graphs'],
        par: 19000,
        hints: [
          'Do not trust a quiet minute. Look at the failures over the last half hour.',
          'Compare the two data centres, during a good minute and during a bad one.',
          'One of them goes missing again and again. Can the other one do it alone?',
        ],
      },
    },
    make: (v, s) => new Devops3(v, s),
  },
]
