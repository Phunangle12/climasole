/* =========================================================
   CLIMASOLE — điểm khởi động
   ========================================================= */
import { normalizeTextNFC, prefersReducedMotion, supportsWebGL } from './utils.js';
import { outlineSvgPath } from './data/insole-outline.js';
import { initSmoothScroll } from './motion/smooth.js';
import { runPreloader } from './motion/preloader.js';
import { initTextReveals } from './motion/text.js';
import { initCursor } from './motion/cursor.js';
import { initMarquee } from './motion/marquee.js';
import { initNav } from './motion/nav.js';
import { StageFacade } from './three/stage-facade.js';
import { initHero } from './sections/hero.js';
import { initAnatomy } from './sections/anatomy.js';
import { initModes } from './sections/modes.js';
import { initNovelty } from './sections/novelty.js';
import { initSurvey } from './sections/survey.js';
import { initLife } from './sections/life.js';
import { initHandbook } from './sections/handbook.js';
import { initStory, initProblem } from './sections/story.js';
import { initMeet, initFinal } from './sections/meet.js';
import { initMaterials } from './sections/materials.js';
import { initHowTo } from './sections/howto.js';
import { initRoadmap, initTeam } from './sections/roadmap.js';

const { gsap, ScrollTrigger, SplitText, DrawSVGPlugin, MorphSVGPlugin, MotionPathPlugin, CustomEase, Flip } = window;
gsap.registerPlugin(ScrollTrigger, SplitText, DrawSVGPlugin, MorphSVGPlugin, MotionPathPlugin, CustomEase, Flip);

// Bộ "nhịp" chuyển động chung của cả trang
CustomEase.create('climaOut', 'M0,0 C0.16,1 0.3,1 1,1');
CustomEase.create('climaInOut', 'M0,0 C0.65,0 0.35,1 1,1');

const reduced = prefersReducedMotion();
document.documentElement.classList.toggle('reduced-motion', reduced);
normalizeTextNFC(document.body);

// Đường viền miếng lót dùng chung cho preloader, logo menu, con dấu
const outline = outlineSvgPath(400, 160);
document.querySelectorAll('[data-outline]').forEach((p) => p.setAttribute('d', outline));

const scroller = initSmoothScroll({ reduced });
const stage = new StageFacade();

initNav({ scroller, reduced });
initCursor({ reduced });
initMarquee({ reduced });
// Thứ tự khởi tạo = thứ tự trên trang (để các đoạn ghim tính đúng vị trí)
const hero = initHero({ stage, reduced, scroller });
initStory({ reduced });
initProblem({ reduced });
initMeet({ stage, reduced });
initAnatomy({ stage, reduced });
initModes({ stage, reduced });
initMaterials({ reduced });
initHowTo({ reduced });
initNovelty({ reduced });
initSurvey({ reduced });
initLife({ reduced });
initRoadmap({ reduced });
initHandbook({ reduced, scroller });
initTeam({ reduced });
initFinal({ stage, reduced });
initTextReveals({ reduced });

const fontsReady = Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 3000))]);

// Mô hình 3D: nạp sau khi font sẵn sàng (nhãn vải dùng font Be Vietnam Pro).
// Máy không hỗ trợ WebGL → giữ hình SVG minh họa tĩnh.
const webgl = supportsWebGL();
document.documentElement.classList.toggle('no-webgl', !webgl);
if (webgl) {
  fontsReady
    .then(() => import('./three/stage.js'))
    .then(({ Stage }) => {
      const impl = new Stage(document.querySelector('.stage'), { reduced });
      stage.attach(impl);
      gsap.ticker.add(impl.tick);
      document.documentElement.classList.add('has-3d');
    })
    .catch((err) => console.warn('[CLIMASOLE] Không khởi tạo được 3D, dùng hình minh họa tĩnh.', err));
}

fontsReady.then(() => ScrollTrigger.refresh());
// Móc kiểm thử (xem trạng thái trong DevTools): window.__climasole.stage
window.__climasole = { stage, scroller };
runPreloader({ reduced }).then(() => hero.intro());
