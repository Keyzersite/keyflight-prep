/* KeyFlight Prep — chargeur des modules ajoutés (bloc-notes de vol, quiz…).
   Pour ajouter un module : l'ajouter à cette liste (et au cache de sw.js). */
'use strict';
['js/notes.js', 'js/quiz.js', 'js/tour.js', 'js/sync.js', 'js/rtba.js', 'js/vfrpts.js', 'js/vac.js', 'js/soleil.js', 'js/traffic.js', 'js/debrief.js', 'js/carbu.js', 'js/secours.js', 'js/minimums.js', 'js/terrain.js', 'js/anticip.js', 'js/navplus.js', 'js/schema.js', 'js/accm.js'].forEach(src => {
  const s = document.createElement('script'); s.src = src; s.async = false; document.head.appendChild(s);
});
