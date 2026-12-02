
// XOGO PAU — mundo3d.js — Mapa 3D real con Three.js (WebGL)
// NO duplica progreso/desbloqueos: lee SIEMPRE window.islands + getMapState(curMode)
// NO crea misiones: llama a selectIslandOnMap() y enterIslandWithPortal() ya existentes.
import * as THREE from 'three';
(function(){
  var container=null, renderer=null, scene=null, camera=null, raycaster=new THREE.Raycaster(), pointer=new THREE.Vector2();
  var islands3D=[], labels=[], water=null, clouds=[], waterfalls=[], floating=[];
  var builtFor='', builtMode=null, raf=0, running=false, clock=new THREE.Clock();
  var orbit={theta:0.55, phi:0.92, dist:52, target:new THREE.Vector3(0,0,0), tTheta:0.55, tPhi:0.92, tDist:52};
  var HOME={theta:0.55, phi:0.92, dist:52};
  var dragging=false, lastX=0, lastY=0, pinchDist=0, hovered=null, selected=null, moved=false;
  var isMobile = matchMedia('(pointer:coarse)').matches || innerWidth<760;
  var lowPower = isMobile || (navigator.hardwareConcurrency||8)<=4;

  function state(){ try{ return window.getMapState(window.curMode); }catch(e){ return {unlockedIsland:1,islandStars:{},islandRelics:{}}; } }
  function worldPos(isl){ return { x:(isl.x-560)/26, z:(isl.y-280)/26 }; }
  function palette(theme){
    var p={grass:0x3fae5a, sand:0xf2d492, rock:0x8a6a4d, accent:0x22d3ee};
    if(/water|membrane|archaea|respChain/.test(theme)) p={grass:0x2fae8a, sand:0xf7e8b0, rock:0x6b7a8a, accent:0x38bdf8};
    if(/sugar|amino|golgi|yeast/.test(theme)) p={grass:0x7bc24a, sand:0xfde68a, rock:0xa07a4a, accent:0xfbbf24};
    if(/mito|enzyme|mutation|bacteria/.test(theme)) p={grass:0x4a8a3a, sand:0xd9b98a, rock:0x5a4a3a, accent:0xfb7185};
    if(/chloro|calvin|wall|polysac/.test(theme)) p={grass:0x2e9e4a, sand:0xe8d9a0, rock:0x7a6a4a, accent:0x34d399};
    if(/dna|nucleus|replication|transcription/.test(theme)) p={grass:0x3a7bd5, sand:0xe6d9a8, rock:0x6a5a8a, accent:0xa78bfa};
    return p;
  }
  function canvasTexture(draw,w,h){ var c=document.createElement('canvas'); c.width=w; c.height=h; draw(c.getContext('2d'),w,h); var t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t; }
  function labelSprite(isl, unlocked, stars){
    var tex=canvasTexture(function(ctx,w,h){
      ctx.clearRect(0,0,w,h);
      ctx.fillStyle='rgba(6,18,30,0.88)'; ctx.strokeStyle= unlocked?'rgba(52,211,153,0.9)':'rgba(148,163,184,0.9)'; ctx.lineWidth=4;
      var r=28; ctx.beginPath(); ctx.roundRect(4,4,w-8,h-8,r); ctx.fill(); ctx.stroke();
      ctx.fillStyle='#fff'; ctx.font='bold 44px system-ui'; ctx.textAlign='center';
      ctx.fillText(isl.icon, w/2, 62);
      ctx.font='bold 30px system-ui'; ctx.fillText(isl.name.replace(/^Illa\s+/i,''), w/2, 104);
      ctx.font='26px system-ui'; ctx.fillStyle='#fbbf24'; ctx.fillText('★'.repeat(stars)+'☆'.repeat(3-stars), w/2, 138);
      ctx.fillStyle= unlocked?'#4ade80':'#cbd5e1'; ctx.font='bold 22px system-ui'; ctx.fillText(unlocked?'DESBLOQUEADA':'🔒 BLOQUEADA', w/2, 168);
    }, 340, 184);
    var m=new THREE.SpriteMaterial({map:tex, transparent:true, depthWrite:false});
    var s=new THREE.Sprite(m); s.scale.set(7.2,3.9,1); return s;
  }
  function makeTree(matTrunk, matLeaf){
    var g=new THREE.Group();
    var trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.12,0.22,1.1,6), matTrunk); trunk.position.y=0.55; trunk.castShadow=!lowPower;
    var c1=new THREE.Mesh(new THREE.ConeGeometry(0.85,1.7,7), matLeaf); c1.position.y=1.7; c1.castShadow=!lowPower;
    var c2=new THREE.Mesh(new THREE.ConeGeometry(0.6,1.2,7), matLeaf); c2.position.y=2.45;
    g.add(trunk,c1,c2); return g;
  }
  function makePalm(matTrunk, matLeaf){
    var g=new THREE.Group();
    var trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.2,1.9,6), matTrunk); trunk.position.y=0.95; trunk.rotation.z=0.12; trunk.castShadow=!lowPower;
    g.add(trunk);
    for(var i=0;i<6;i++){ var leaf=new THREE.Mesh(new THREE.BoxGeometry(1.5,0.08,0.28), matLeaf); leaf.position.set(Math.cos(i*1.05)*0.6,2.0,Math.sin(i*1.05)*0.6); leaf.rotation.y=-i*1.05; leaf.rotation.z=0.28; g.add(leaf); }
    var nut=new THREE.Mesh(new THREE.SphereGeometry(0.16,8,6), new THREE.MeshStandardMaterial({color:0x8a4a1a,roughness:0.9})); nut.position.y=1.9; g.add(nut);
    return g;
  }
  function build(){
    if(!window.islands || !window.islands.length) return;
    var key=window.curMode+'|'+window.islands.map(function(i){return i.name;}).join(',');
    if(builtFor===key && scene) return;
    dispose(); builtFor=key; builtMode=window.curMode;
    container=document.getElementById('map-3d-container');
    if(!container) return;
    scene=new THREE.Scene();
    scene.background=new THREE.Color(0x87c5eb);
    scene.fog=new THREE.Fog(0x9ed6f2, 70, 145);
    camera=new THREE.PerspectiveCamera(48, container.clientWidth/Math.max(1,container.clientHeight), 0.1, 400);
    renderer=new THREE.WebGLRenderer({antialias:!lowPower, powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower?1.5:2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled=!lowPower; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.08;
    container.innerHTML=''; container.appendChild(renderer.domElement);
    // Luces
    scene.add(new THREE.HemisphereLight(0xbfeaff, 0x2a5a3a, 1.05));
    var sun=new THREE.DirectionalLight(0xfff2c8, lowPower?1.5:2.0); sun.position.set(28,42,18);
    sun.castShadow=!lowPower; if(!lowPower){ sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.left=-45; sun.shadow.camera.right=45; sun.shadow.camera.top=45; sun.shadow.camera.bottom=-45; sun.shadow.camera.far=120; }
    scene.add(sun); scene.add(new THREE.AmbientLight(0x8ecbff, 0.35));
    // Cielo: sol + nubes volumétricas simples
    var skyGeo=new THREE.SphereGeometry(160,24,16); var skyMat=new THREE.MeshBasicMaterial({side:THREE.BackSide, map:canvasTexture(function(ctx,w,h){ var g=ctx.createLinearGradient(0,0,0,h); g.addColorStop(0,'#2f7fd0'); g.addColorStop(0.45,'#7ec3ef'); g.addColorStop(0.8,'#cfeefc'); g.addColorStop(1,'#eaf8ff'); ctx.fillStyle=g; ctx.fillRect(0,0,w,h); },512,256)});
    scene.add(new THREE.Mesh(skyGeo, skyMat));
    var sunMesh=new THREE.Mesh(new THREE.SphereGeometry(7,16,12), new THREE.MeshBasicMaterial({color:0xfff3a0})); sunMesh.position.set(70,72,-70); scene.add(sunMesh);
    var cloudMat=new THREE.MeshStandardMaterial({color:0xffffff, roughness:1, transparent:true, opacity:0.92, flatShading:true});
    for(var ci=0;ci<10;ci++){ var cl=new THREE.Group(); var n=3+Math.floor(Math.random()*3); for(var k=0;k<n;k++){ var b=new THREE.Mesh(new THREE.SphereGeometry(2.2+Math.random()*1.6,10,8), cloudMat); b.position.set(k*2.6-n*1.2, Math.random()*0.6, Math.random()*1.2); b.scale.y=0.55; cl.add(b);} cl.position.set(-60+ci*13, 30+Math.random()*10, -50+Math.random()*70); cl.userData.speed=0.4+Math.random()*0.5; clouds.push(cl); scene.add(cl); }
    // Agua con olas (vértices animados)
    var wgeo=new THREE.PlaneGeometry(150,110,64,44); wgeo.rotateX(-Math.PI/2);
    var wmat=new THREE.MeshStandardMaterial({color:0x1a9bd6, roughness:0.18, metalness:0.15, transparent:true, opacity:0.94});
    water=new THREE.Mesh(wgeo,wmat); water.position.y=-0.55; scene.add(water);
    water.userData.base=wgeo.attributes.position.array.slice();
    // Materiales compartidos
    var trunkMat=new THREE.MeshStandardMaterial({color:0x7a4a26, roughness:0.95});
    var rockMat=new THREE.MeshStandardMaterial({color:0x8d7a68, roughness:1, flatShading:true});
    var st=state();
    window.islands.forEach(function(isl, idx){
      var p=worldPos(isl), pal=palette(isl.theme);
      var unlocked=isl.id<=st.unlockedIsland, stars=(st.islandStars&&st.islandStars[isl.id])||0, hasRelic=!!(st.islandRelics&&st.islandRelics[isl.id]);
      var size=2.6+(idx%3)*0.5 + (idx===10?1.1:0);
      var height=1.2+((idx*37)%5)*0.55 + (idx===10?1.4:0); // alturas distintas, isla final más alta
      var g=new THREE.Group(); g.position.set(p.x,0,p.z); g.userData={idx:idx, isl:isl, unlocked:unlocked};
      var grassMat=new THREE.MeshStandardMaterial({color: unlocked?pal.grass:0x5a6a72, roughness:0.9, flatShading:true});
      var sandMat=new THREE.MeshStandardMaterial({color:pal.sand, roughness:0.95});
      // Base rocosa invertida (volumen real) + meseta
      var base=new THREE.Mesh(new THREE.CylinderGeometry(size*0.92, size*0.42, height+2.4, 9), new THREE.MeshStandardMaterial({color:0x6e5a4a, roughness:1, flatShading:true}));
      base.position.y=-1.2; base.castShadow=!lowPower; base.receiveShadow=true; g.add(base);
      var top=new THREE.Mesh(new THREE.CylinderGeometry(size, size*0.88, 1.15, 10), grassMat); top.position.y=height*0.45; top.receiveShadow=true; top.castShadow=!lowPower; g.add(top);
      var beach=new THREE.Mesh(new THREE.CylinderGeometry(size*1.06, size*0.96, 0.28, 10), sandMat); beach.position.y=height*0.45-0.58; beach.receiveShadow=true; g.add(beach);
      // Montaña / acantilado según índice
      if(idx%2===0){ var mtn=new THREE.Mesh(new THREE.ConeGeometry(size*0.52, 2.6+height*0.7, 7), new THREE.MeshStandardMaterial({color:pal.rock, roughness:1, flatShading:true})); mtn.position.set(size*0.22, height*0.45+1.4, -size*0.18); mtn.castShadow=!lowPower; g.add(mtn);
        var snow=new THREE.Mesh(new THREE.ConeGeometry(size*0.18,0.8,7), new THREE.MeshStandardMaterial({color:0xffffff, roughness:0.9, flatShading:true})); snow.position.set(size*0.22, height*0.45+2.35, -size*0.18); g.add(snow);
      } else { var cliff=new THREE.Mesh(new THREE.BoxGeometry(size*0.7,1.8, size*0.55), new THREE.MeshStandardMaterial({color:pal.rock, roughness:1, flatShading:true})); cliff.position.set(-size*0.3, height*0.45+0.8, size*0.2); cliff.rotation.y=0.4; cliff.castShadow=!lowPower; g.add(cliff); }
      // Anillo de selección / néboa
      var ringMat=new THREE.MeshBasicMaterial({color: unlocked?(hasRelic?0xfbbf24:0x34d399):0x94a3b8, transparent:true, opacity:0.95});
      var ring=new THREE.Mesh(new THREE.TorusGeometry(size+0.55, 0.14, 8, 36), ringMat); ring.rotation.x=Math.PI/2; ring.position.y=height*0.45+0.12; ring.name='ring'; g.add(ring);
      if(!unlocked){ var fog=new THREE.Mesh(new THREE.SphereGeometry(size+0.5,14,10), new THREE.MeshStandardMaterial({color:0x9fb4c4, transparent:true, opacity:0.42, roughness:1})); fog.position.y=height*0.45+0.7; fog.scale.y=0.62; g.add(fog); }
      // Vegetación instanciada por isla (palmeras / árboles / arbustos / hierba)
      var leafMat=new THREE.MeshStandardMaterial({color: unlocked?0x2f9e44:0x4a5a52, roughness:0.9, flatShading:true});
      var treeCount=5+ (idx%4);
      for(var t=0;t<treeCount;t++){ var tree=(t%2===0)?makePalm(trunkMat, leafMat):makeTree(trunkMat, leafMat); var a=t*2.3+idx, r=size*0.52*Math.abs(Math.sin(a)); tree.position.set(Math.cos(a)*r, height*0.45+0.55, Math.sin(a)*r); var s=0.8+((t*29)%4)*0.15; tree.scale.setScalar(s); g.add(tree); }
      for(var b=0;b<7;b++){ var bush=new THREE.Mesh(new THREE.IcosahedronGeometry(0.28+Math.random()*0.2,1), leafMat); var ab=b*1.7+idx*0.7; bush.position.set(Math.cos(ab)*size*0.68, height*0.45+0.68, Math.sin(ab)*size*0.68); bush.castShadow=!lowPower; g.add(bush); }
      for(var r2=0;r2<4;r2++){ var rock=new THREE.Mesh(new THREE.DodecahedronGeometry(0.32+Math.random()*0.25,0), rockMat); var ar=r2*2.1+idx; rock.position.set(Math.cos(ar)*size*0.85, height*0.45+0.6, Math.sin(ar)*size*0.85); rock.castShadow=!lowPower; g.add(rock); }
      // Cascada en islas 1, 4 y 7 (índices 1,4,7) + isla final
      if([1,4,7,10].indexOf(idx)!==-1){ var wf=new THREE.Mesh(new THREE.PlaneGeometry(0.55,2.4), new THREE.MeshBasicMaterial({color:0x7dd3fc, transparent:true, opacity:0.78, side:THREE.DoubleSide})); wf.position.set(size*0.75, height*0.45-0.5, size*0.35); wf.userData.phase=idx; waterfalls.push(wf); g.add(wf);
        var pool=new THREE.Mesh(new THREE.CircleGeometry(0.7,14), new THREE.MeshBasicMaterial({color:0x38bdf8, transparent:true, opacity:0.8})); pool.rotation.x=-Math.PI/2; pool.position.set(size*0.78, -0.4, size*0.38); g.add(pool); }
      // Tótem / portal decorativo + cofre si hay reliquia
      var totem=new THREE.Mesh(new THREE.CylinderGeometry(0.22,0.3,1.1,6), new THREE.MeshStandardMaterial({color: hasRelic?0xfbbf24:0x38bdf8, roughness:0.6})); totem.position.set(0, height*0.45+1.05, 0); totem.castShadow=!lowPower; g.add(totem);
      var orb=new THREE.Mesh(new THREE.SphereGeometry(0.32,12,10), new THREE.MeshBasicMaterial({color: hasRelic?0xfde047:0x67e8f9})); orb.position.set(0, height*0.45+1.85, 0); g.add(orb); orb.userData.float=true; floating.push(orb);
      var spr=labelSprite(isl, unlocked, stars); spr.position.y=height*0.45+3.4; g.add(spr); labels.push(spr);
      // Hitbox invisible grande para clic fácil en móvil
      var hit=new THREE.Mesh(new THREE.CylinderGeometry(size+0.7, size+0.7, 5, 8), new THREE.MeshBasicMaterial({visible:false})); hit.position.y=height*0.45+0.8; hit.userData={idx:idx, isl:isl}; hit.name='hit'; g.add(hit);
      g.traverse(function(o){ if(o.isMesh && o.name!=='hit') o.userData.islandIdx=idx; });
      scene.add(g); islands3D.push(g);
    });
    updateCamera(true);
  }
  function dispose(){ if(renderer){ cancelAnimationFrame(raf); running=false; try{ renderer.dispose(); }catch(e){} } islands3D=[]; labels=[]; clouds=[]; waterfalls=[]; floating=[]; }
  function updateCamera(immediate){
    var th=orbit.tTheta, ph=orbit.tPhi, d=orbit.tDist;
    var x=orbit.target.x + d*Math.sin(ph)*Math.sin(th), y=orbit.target.y + d*Math.cos(ph), z=orbit.target.z + d*Math.sin(ph)*Math.cos(th);
    if(immediate){ orbit.theta=th; orbit.phi=ph; orbit.dist=d; camera.position.set(x,y,z); }
    camera.position.set(x,y,z); camera.lookAt(orbit.target);
  }
  function animate(){
    if(!running) return; raf=requestAnimationFrame(animate);
    var t=clock.getElapsedTime();
    orbit.theta += (orbit.tTheta-orbit.theta)*0.08; orbit.phi += (orbit.tPhi-orbit.phi)*0.08; orbit.dist += (orbit.tDist-orbit.dist)*0.08;
    updateCamera(false);
    if(water){ var pos=water.geometry.attributes.position; var base=water.userData.base; for(var i=0;i<pos.count;i++){ var bx=base[i*3], bz=base[i*3+2]; pos.array[i*3+1]=Math.sin(bx*0.28+t*1.4)*0.22+Math.cos(bz*0.32+t*1.1)*0.18; } pos.needsUpdate=true; water.geometry.computeVertexNormals(); }
    clouds.forEach(function(c){ c.position.x+=c.userData.speed*0.02; if(c.position.x>75) c.position.x=-75; });
    waterfalls.forEach(function(w){ w.material.opacity=0.6+Math.sin(t*3+w.userData.phase)*0.18; w.scale.y=1+Math.sin(t*2.4+w.userData.phase)*0.06; });
    floating.forEach(function(o,i){ o.position.y += Math.sin(t*2+i)*0.002; });
    islands3D.forEach(function(g,i){ var ring=g.getObjectByName('ring'); if(ring){ var sel=(selected===i||hovered===i); ring.scale.setScalar(sel?1.12+Math.sin(t*4)*0.04:1); ring.material.opacity=sel?1:0.85; } });
    if(renderer && scene && camera) renderer.render(scene,camera);
  }
  function pick(e){
    if(!renderer) return null;
    var r=renderer.domElement.getBoundingClientRect();
    var cx=(e.clientX!==undefined?e.clientX:(e.touches&&e.touches[0].clientX)), cy=(e.clientY!==undefined?e.clientY:(e.touches&&e.touches[0].clientY));
    pointer.x=((cx-r.left)/r.width)*2-1; pointer.y=-((cy-r.top)/r.height)*2+1;
    raycaster.setFromCamera(pointer,camera);
    var hits=raycaster.intersectObjects(islands3D,true);
    for(var i=0;i<hits.length;i++){ var o=hits[i].object; if(o.userData && o.userData.idx!==undefined) return o.userData.idx; var p=o.parent; while(p){ if(p.userData && p.userData.idx!==undefined) return p.userData.idx; p=p.parent; } }
    return null;
  }
  function select3D(idx, fromClick){
    if(idx===null||idx===undefined) return;
    selected=idx;
    try{ window.selectIslandOnMap(idx, window.selectedIslandIdx); }catch(e){}
    var isl=window.islands[idx]; if(isl){ var p=worldPos(isl); orbit.target.set(p.x,1,p.z); }
    var el=document.getElementById('map3d-hint'); if(el && isl) el.textContent='Seleccionada: '+isl.icon+' '+isl.name+' — toca de novo para entrar, ou usa “Cruzar porta da illa ▶” abaixo.';
  }
  function bind(){
    if(!renderer) return; var el=renderer.domElement;
    el.addEventListener('pointerdown', function(e){ dragging=true; moved=false; lastX=e.clientX; lastY=e.clientY; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', function(e){
      if(dragging){
        var dx=e.clientX-lastX, dy=e.clientY-lastY; lastX=e.clientX; lastY=e.clientY;
        if(Math.abs(dx)+Math.abs(dy)>2) moved=true;
        orbit.tTheta -= dx*0.008; orbit.tPhi = THREE.MathUtils.clamp(orbit.tPhi - dy*0.006, 0.35, 1.35);
      } else { var h=pick(e); if(h!==hovered){ hovered=h; el.style.cursor=h!==null?'pointer':'grab'; } }
    });
    function end(e){ if(dragging && !moved){ var idx=pick(e); if(idx!==null){ if(selected===idx){ try{ window.enterIslandWithPortal(idx); }catch(err){} } else select3D(idx,true); } } dragging=false; pinchDist=0; }
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', function(){ dragging=false; });
    el.addEventListener('wheel', function(e){ e.preventDefault(); orbit.tDist=THREE.MathUtils.clamp(orbit.tDist + e.deltaY*0.045, 16, 78); }, {passive:false});
    el.addEventListener('touchstart', function(e){ if(e.touches.length===2) pinchDist=Math.hypot(e.touches[0].clientX-e.touches[1].clientX, e.touches[0].clientY-e.touches[1].clientY); }, {passive:true});
    el.addEventListener('touchmove', function(e){ if(e.touches.length===2 && pinchDist){ var d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX, e.touches[0].clientY-e.touches[1].clientY); orbit.tDist=THREE.MathUtils.clamp(orbit.tDist + (pinchDist-d)*0.08, 16, 78); pinchDist=d; e.preventDefault(); } }, {passive:false});
    el.addEventListener('dblclick', function(e){ var idx=pick(e); if(idx!==null) try{ window.enterIslandWithPortal(idx); }catch(err){} });
  }
  function start3D(){
    try{ build(); }catch(e){ console.warn('3D non dispoñible', e); switchTo2D(); return; }
    if(!renderer) { switchTo2D(); return; }
    bind(); if(!running){ running=true; animate(); }
    // Sincronizar selección actual del 2D
    if(typeof window.selectedIslandIdx==='number') select3D(window.selectedIslandIdx,false);
  }
  function switchTo2D(){
    var b2=document.getElementById('btn-map-2d'), b3=document.getElementById('btn-map-3d');
    if(b2) b2.classList.add('active'); if(b3) b3.classList.remove('active');
    var s2=document.getElementById('map-viewport'), s3=document.getElementById('map-3d-container');
    if(s2) s2.style.display=''; if(s3) s3.style.display='none';
    running=false; cancelAnimationFrame(raf);
  }
  function switchTo3D(){
    var b2=document.getElementById('btn-map-2d'), b3=document.getElementById('btn-map-3d');
    if(b2) b2.classList.remove('active'); if(b3) b3.classList.add('active');
    var s2=document.getElementById('map-viewport'), s3=document.getElementById('map-3d-container');
    if(s2) s2.style.display='none'; if(s3) s3.style.display='';
    if(!window.WebGLRenderingContext){ switchTo2D(); return; }
    start3D();
  }
  window.XOGO3D={ switchTo2D:switchTo2D, switchTo3D:switchTo3D, rebuild:function(){ builtFor=''; start3D(); } };
  // Envolver openCampaignMap para reconstruir 3D al cambiar de mapa, sin tocar su lógica
  function wrap(){
    if(window.openCampaignMap && !window.openCampaignMap.__wrapped3d){
      var orig=window.openCampaignMap; var w=function(mode,walk){ var r=orig.apply(this,arguments); setTimeout(function(){ if(document.getElementById('btn-map-3d') && document.getElementById('btn-map-3d').classList.contains('active')) start3D(); else builtFor=''; },80); return r; }; w.__wrapped3d=true; window.openCampaignMap=w;
    }
    var b2=document.getElementById('btn-map-2d'), b3=document.getElementById('btn-map-3d'), reset=document.getElementById('btn-map-3d-reset');
    if(b2) b2.onclick=switchTo2D; if(b3) b3.onclick=switchTo3D;
    if(reset) reset.onclick=function(){ orbit.tTheta=HOME.theta; orbit.tPhi=HOME.phi; orbit.tDist=HOME.dist; orbit.target.set(0,0,0); };
    window.addEventListener('resize', function(){ if(renderer && container && container.clientWidth){ camera.aspect=container.clientWidth/container.clientHeight; camera.updateProjectionMatrix(); renderer.setSize(container.clientWidth, container.clientHeight); } });
    // Cuando termina una misión / se reinicia mapa, el 3D se resincroniza al volver
    document.addEventListener('click', function(e){ if(e.target && (e.target.id==='rst' || e.target.id==='again' || e.target.id==='mn')) builtFor=''; });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', wrap); else wrap();
  // Auto-fallback: si Three falla, el 2D queda intacto (no se fuerza 3D)
})();
