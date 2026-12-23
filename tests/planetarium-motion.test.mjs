import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {hitTestPlanetarium} from '../app/planetarium/hit-test.ts';
import {calculatePlanetariumHouses} from '../app/planetarium/placidus-houses.ts';
import {houseLayerGeometry} from '../app/planetarium/house-layer.ts';
import {calculatePlanetarySnapshot} from '../app/planetarium/astronomy-position-service.ts';
import {activeZodiacDegreeLabels,zodiacDegreeLabelRects,rotatePlanetariumView,zoomPlanetariumView,responsiveDefaultView} from '../app/planetarium/canvas-renderer.ts';
import {readPlanetariumPreferences} from '../app/planetarium/preferences.ts';

// The six sensor-specific cases now enforce its removal and the surviving manual contract.
// Shared hit testing / Placidus cases below retain their original assertions.
test('removed sensor filter has no sample, jitter or rate-limiting entry point',async()=>{
  await assert.rejects(readFile(new URL('../app/planetarium/motion-view.ts',import.meta.url)),{code:'ENOENT'});
  const canvas=await readFile(new URL('../app/planetarium/PlanetariumCanvas.tsx',import.meta.url),'utf8');
  assert.doesNotMatch(canvas,/MotionViewFilter|composeMotionView|motionOffset|ZERO_MOTION/);
});
test('manual rotation wraps and responsive reset needs no heading or screen calibration',()=>{
  const original=Math.PI*2-.04;
  assert.ok(Math.abs(rotatePlanetariumView(original,10)-.04)<1e-12);
  for(const mode of ['orbit','zodiac'])for(const [width,height] of [[360,800],[800,360]]){
    const reset=responsiveDefaultView(mode,width,height,false);
    assert.equal(reset.rotation,0);assert.equal(reset.panX,0);assert.equal(reset.panY,0);assert.ok(reset.zoom>=.7);
  }
});
test('manual zoom and rotation preserve immutable astronomical data without sensor composition',()=>{
  const snapshot=calculatePlanetarySnapshot(new Date('2026-09-20T12:00:00Z')),before=JSON.stringify(snapshot);
  const manual=Object.freeze({zoom:1,rotation:.6,panX:0,panY:0});
  const next=zoomPlanetariumView(manual,1.5,'orbit');
  assert.deepEqual(next,{zoom:1.5,rotation:.6,panX:0,panY:0});
  assert.equal(rotatePlanetariumView(next.rotation,50),1);
  assert.equal(JSON.stringify(snapshot),before);assert.equal(manual.rotation,.6);assert.equal(manual.zoom,1);
});
test('web lifecycle no longer attaches, resumes or requests any device orientation source',async()=>{
  const root=new URL('../app/planetarium/',import.meta.url);
  for(const file of await readdir(root))if(/\.(ts|tsx)$/.test(file)){
    const source=await readFile(new URL(file,root),'utf8');
    assert.doesNotMatch(source,/deviceorientation|devicemotion|DeviceOrientationEvent|startWebOrientationTracking|usePlanetariumMotion|AbsoluteOrientationSensor|RelativeOrientationSensor/);
  }
});
test('stale sensor preferences cannot enable tracking and preserve all manual settings',()=>{
  const settings={mode:'zodiac',speed:'week',showLabels:false,timelineScale:'year',timelineCollapsed:true};
  assert.deepEqual(readPlanetariumPreferences(JSON.stringify({...settings,motion:true,motionEnabled:true,phoneTracking:true})),readPlanetariumPreferences(JSON.stringify(settings)));
});
test('sensor permission and timeout helpers are absent while manual pointer lifecycle remains',async()=>{
  for(const file of ['orientation-source.ts','use-planetarium-motion.ts'])await assert.rejects(readFile(new URL('../app/planetarium/'+file,import.meta.url)),{code:'ENOENT'});
  const canvas=await readFile(new URL('../app/planetarium/PlanetariumCanvas.tsx',import.meta.url),'utf8');
  assert.match(canvas,/onPointerDown=\{pointerDown\}/);assert.match(canvas,/onPointerCancel=.*finishPointer\(event, false\)/);
  assert.doesNotMatch(canvas,/requestPermission|onResetMotion/);
});

test('visible labels and object centers select the right object without moving targets',()=>{
  const targets=Object.freeze([Object.freeze({id:'sun',x:100,y:100,radius:24,labelRect:{x:150,y:30,width:50,height:18}}),Object.freeze({id:'moon',x:158,y:40,radius:24})]);
  assert.equal(hitTestPlanetarium(targets,{x:180,y:35}).id,'sun');
  assert.equal(hitTestPlanetarium(targets,{x:100,y:100}).id,'sun');
  assert.equal(hitTestPlanetarium(targets,{x:157,y:60}).id,'moon');
  assert.equal(hitTestPlanetarium(targets,{x:0,y:0}),undefined);assert.equal(targets[0].x,100);
});

test('degree-label obstacles use the displayed positions and preserve the astronomical degrees',()=>{
  const snapshot=calculatePlanetarySnapshot(new Date('2026-09-20T12:00:00Z')),before=JSON.stringify(snapshot);
  for(const width of [360,390,412])for(const rotation of [0,.25,Math.PI]){
    const labels=zodiacDegreeLabelRects(snapshot,width,440,{zoom:1,panX:0,panY:0,rotation},14);
    assert.deepEqual(labels.map(({label,degree})=>({label,degree})),activeZodiacDegreeLabels(snapshot).map(({label,degree})=>({label,degree})));
    for(const {x,y,rect} of labels){assert.ok(Math.abs(rect.x+rect.width/2-x)<1e-9);assert.ok(Math.abs(rect.y+rect.height/2-y)<1e-9);assert.ok(rect.x>=14 && rect.x+rect.width<=width-14);}
  }
  assert.equal(JSON.stringify(snapshot),before);
});

// Structural fixture, not an astronomical reference. Real Swiss runs in browser QA.
const cusps=[10,36,63,100,139,168,190,216,243,280,319,348];
const raw=()=>({cusps:[0,...cusps],ascendant:10,mc:280});
const adapter=(overrides={})=>({initialize:async()=>{},dateToJulianDay:()=>2461304,calculatePosition:()=>({longitude:23.4}),calculatePlacidusHouses:raw,...overrides});
const date=new Date('2026-09-20T12:00:00Z'),location={latitude:41,longitude:29};
test('house layer uses adapter Placidus and retains all cusp, ASC and MC angles',async()=>{
  let args;const houses=await calculatePlanetariumHouses(date,location,adapter({calculatePlacidusHouses:(...values)=>{args=values;return raw();}}));
  assert.deepEqual(args,[2461304,41,29]);assert.deepEqual(houses.cusps,cusps);assert.equal(houses.ascendant,houses.cusps[0]);assert.equal(houses.midheaven,houses.cusps[9]);
  assert.equal(houses.system,'placidus');assert.equal(+houses.calculatedAt,+date);
  const geometry=houseLayerGeometry(houses,{x:180,y:220},150,0);
  assert.equal(geometry.cusps.length,12);assert.equal(geometry.layout.placements.length,14);assert.equal(geometry.layout.hiddenCount,0);assert.equal(geometry.layout.overlapCount,0);
  const rotated=houseLayerGeometry(houses,{x:180,y:220},150,Math.PI/2);
  assert.ok(Math.abs(rotated.cusps[0].to.x-180+(geometry.cusps[0].to.y-220))<1e-9);
});
test('missing/invalid observer or polar Placidus does not invoke house calculation',async()=>{
  let calls=0;const source=adapter({calculatePlacidusHouses:()=>{calls++;return raw();}});
  for(const loc of [undefined,{latitude:NaN,longitude:29},{latitude:91,longitude:29},{latitude:41,longitude:181},{latitude:67,longitude:29},{latitude:-89,longitude:29}])await assert.rejects(calculatePlanetariumHouses(date,loc,source));
  assert.equal(calls,0);
});
test('house result rejects wrong ASC/MC, invalid cusps and substituted equal/quadrant houses',async()=>{
  const cases=[{...raw(),ascendant:11},{...raw(),mc:281},{...raw(),cusps:[NaN,...cusps.slice(1)]},{...raw(),cusps:cusps.slice(0,11)}, {cusps:Array.from({length:12},(_,i)=>i*30),ascendant:0,mc:270},{cusps:[0,20,40,60,100,140,180,200,220,240,280,320],ascendant:0,mc:240}];
  for(const value of cases)await assert.rejects(calculatePlanetariumHouses(date,location,adapter({calculatePlacidusHouses:()=>value})));
});
test('removed phone tracking has no JS entry, native registration or new permission',async()=>{
  const {existsSync}=await import('node:fs');
  for(const path of ['app/planetarium/motion-view.ts','app/planetarium/orientation-source.ts','app/planetarium/use-planetarium-motion.ts','android/app/src/main/java/com/tuzaktepe/zamaninicinde/PlanetariumMotionPlugin.java']) assert.equal(existsSync(new URL('../'+path,import.meta.url)),false);
  for(const path of ['app/planetarium/LiveSolarSystem.tsx','app/planetarium/PlanetariumCanvas.tsx','android/app/src/main/java/com/tuzaktepe/zamaninicinde/MainActivity.java']) assert.doesNotMatch(await readFile(new URL('../'+path,import.meta.url),'utf8'),/PlanetariumMotion|motionOffset|Telefonla takip|deviceorientation/);
  const manifest=await readFile(new URL('../android/app/src/main/AndroidManifest.xml',import.meta.url),'utf8');
  assert.doesNotMatch(manifest,/android\.permission\.(CAMERA|ACCESS_FINE_LOCATION|ACCESS_COARSE_LOCATION|HIGH_SAMPLING_RATE_SENSORS)/);
});
