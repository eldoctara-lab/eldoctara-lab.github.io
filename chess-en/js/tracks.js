window.__TRACKS = {
 "royal": [
  "music/00_Bach.Aria.Goldberg-Variationen.WerckmeisterIII.Harpsichord.Raumklang.ogg",
  "music/06_Domenico.Scarlatti.Sonata.f.minor.Kirkpatrick.466.ogg"
 ],
 "desert": [
  "music/01_J._S._Bach_-_Italian_Concerto_BWV._971_-_2._Andante.ogg",
  "music/07_Domenico.Scarlatti.Sonata.b.minor.Kirkpatrick.87.ogg"
 ],
 "ice": [
  "music/02_Mozart_-_Magic_Flute_Overture.ogg",
  "music/08_Handel_-_Suites_for_Harpsichord_-_No.5_in_E_major_-_The_Harmonious_Blacksmith.ogg"
 ],
 "jungle": [
  "music/03_Mozart_Piano_Quartet_No.1_in_G_Minor_K.478_Third_Movement_Rondo_allegro.ogg",
  "music/09_Schumann_Piano_Sonata_No._1_In_F_Sharp_Minor_Op.11-_1.Introduzione.ogg"
 ],
 "volcano": [
  "music/04_Albinoni_Concerto_for_Oboe_and_Strings_No._2_in_D_minor_Op._9_II._Adagio.ogg"
 ],
 "space": [
  "music/05_Albinoni_Concerto_for_Oboe_and_Strings_No._2_in_D_minor_Op._9_I._Allegro_e_con_presto.ogg"
 ]
};

window.__playTrack = function (world) {
  try {
    var GM = window.__GM; if (!GM || !GM.settings || !GM.settings.sound) return;
    var list = (window.__TRACKS || {})[world] || [];
    if (!list.length) { GM.S.music(world); return; }
    if (!window.__trackIdx) window.__trackIdx = {};
    var i = window.__trackIdx[world] || 0;
    GM.S.track(list[i % list.length]);
  } catch (e) {}
};
