// Serpentara Smash — i palazzi della Serpentara, uno per uno: indirizzo, piani,
// grado di difficoltà, regola della casa, vicini. Si conquistano giocando sul
// loro tetto; i progressi (state.pal) usano il codice OpenStreetMap
// dell'edificio, che non cambia, così la stessa tabella servirà anche per la
// conquista tra giocatori.
//
// La via è quella vera più vicina all'edificio (OpenStreetMap, ODbL). Dove
// OpenStreetMap riporta i numeri civici si usano quelli (tabella CIVICI, che
// corregge anche la via). Negli altri casi il numero del palazzo NON è il
// civico: i palazzi di una via sono contati in ordine lungo la strada. Le righe
// si possono correggere a mano.
//
// [codice OSM, via, palazzo (0 = l'unico della via), zona, piani, altezza,
//  x, z, grado 1-5 (0 = non si conquista), nome se è un luogo pubblico]
const ROWS = [
  ["way/336030474", "Piazza Fernando De Lucia", 1, "S1", 7, 22, -419, -94, 2],
  ["way/336030221", "Piazza Fernando De Lucia", 2, "S1", 7, 22, -444, -59, 2],
  ["way/336030222", "Piazza Fernando De Lucia", 3, "S1", 7, 22, -291, -156, 1, "Consolato di Serpentara"],
  ["way/336030223", "Piazza Fernando De Lucia", 4, "S1", 8, 25, -328, -63, 3],
  ["way/336030475", "Piazza Fernando De Lucia", 5, "S1", 7, 22, -348, -95, 2],
  ["way/336030473", "Piazza Fernando De Lucia", 6, "S1", 6, 19, -344, -167, 1],
  ["way/336030472", "Piazza Fernando De Lucia", 7, "S1", 8, 25, -379, -234, 3],
  ["way/121786214", "Via Edoardo Garbin", 1, "S1", 9, 28, -595, -12, 4],
  ["way/121786205", "Via Edoardo Garbin", 2, "S1", 9, 28, -594, -59, 4],
  ["way/336026363", "Via Enrico Viarisio", 1, "S1", 6, 19, -390, -503, 1],
  ["way/336026361", "Via Enrico Viarisio", 2, "S1", 8, 25, -359, -543, 3],
  ["way/336026581", "Via Erminia Frezzolini", 1, "S1", 7, 22, -605, -245, 3],
  ["way/336026579", "Via Erminia Frezzolini", 2, "S1", 9, 28, -601, -198, 4],
  ["way/121786217", "Via Gaspare Pacchiarotti", 1, "S1", 7, 22, -504, 283, 1],
  ["way/121786216", "Via Gaspare Pacchiarotti", 2, "S1", 7, 22, -462, 259, 1],
  ["way/121786215", "Via Gaspare Pacchiarotti", 3, "S1", 7, 22, -488, 216, 1],
  ["way/121786207", "Via Gaspare Pacchiarotti", 4, "S1", 7, 22, -446, 191, 1],
  ["way/121786206", "Via Gaspare Pacchiarotti", 5, "S1", 7, 22, -472, 146, 1],
  ["way/121786218", "Via Gaspare Pacchiarotti", 6, "S1", 7, 22, -431, 121, 2],
  ["way/336026935", "Via Gennaro Pasquariello", 0, "S1", 2, 7, -96, 92, 0, "Scuola Pacinotti"],
  ["way/121786210", "Via Luigi Cimara", 0, "S1", 9, 28, -295, 155, 4],
  ["way/336026410", "Via Maria Melato", 1, "S1", 9, 28, -345, -406, 3],
  ["way/336026413", "Via Maria Melato", 2, "S1", 9, 28, -323, -372, 3],
  ["way/336026414", "Via Maria Melato", 3, "S1", 9, 28, -375, -381, 3],
  ["way/336026411", "Via Maria Melato", 4, "S1", 9, 28, -355, -347, 3],
  ["way/336026702", "Via Matteo Babini", 1, "S1", 7, 22, -157, -96, 1],
  ["way/336026701", "Via Matteo Babini", 2, "S1", 7, 22, -166, -135, 1],
  ["way/336028094", "Via Nicola Maldacea", 1, "S1", 7, 22, -461, 40, 2],
  ["way/336028803", "Via Nicola Maldacea", 2, "S1", 2, 7, -468, 97, 0, "Centro di riabilitazione CAR"],
  ["way/336028096", "Via Nicola Maldacea", 3, "S1", 9, 28, -407, 51, 3],
  ["way/336028097", "Via Nicola Maldacea", 4, "S1", 3, 10, -388, 56, 1],
  ["way/336026435", "Via Piero Carnabuci", 1, "S1", 7, 22, -426, -370, 3],
  ["way/336026436", "Via Piero Carnabuci", 2, "S1", 8, 25, -468, -365, 3],
  ["way/336026568", "Via Romano Calò", 1, "S1", 9, 28, -600, -129, 3],
  ["way/336026574", "Via Romano Calò", 2, "S1", 9, 28, -631, -154, 3],
  ["way/336026571", "Via Romano Calò", 3, "S1", 9, 28, -659, -127, 3],
  ["way/336026576", "Via Romano Calò", 4, "S1", 9, 28, -629, -102, 3],
  ["way/336026362", "Via Tina Pica", 1, "S1", 7, 22, -315, -633, 2],
  ["way/336026364", "Via Tina Pica", 2, "S1", 8, 25, -339, -586, 3],
  ["way/121786213", "Via Ugo Farulli", 1, "S1", 9, 28, -258, 122, 4],
  ["way/121786209", "Via Ugo Farulli", 0, "S1", 9, 28, -220, 87, 4],
  ["way/336026776", "Piazza Marianna Benti Bulgarelli", 1, "S2", 2, 7, 17, -150, 1],
  ["way/336026775", "Piazza Marianna Benti Bulgarelli", 2, "S2", 8, 25, 56, -161, 2],
  ["way/336025236", "Piazza Marianna Benti Bulgarelli", 3, "S2", 10, 31, 40, -30, 4],
  ["way/553831727", "Via Amerigo Guasti", 1, "S2", 6, 19, 37, -414, 1],
  ["way/336026091", "Via Amerigo Guasti", 2, "S2", 16, 49, 27, -348, 5],
  ["way/424882540", "Via Antonio Colomberti", 1, "S2", 2, 7, -42, -361, 1],
  ["way/423116693", "Via Antonio Colomberti", 2, "S2", 16, 49, -104, -378, 5],
  ["way/424094772", "Via Antonio Colomberti", 3, "S2", 6, 19, -152, -331, 1],
  ["way/424882318", "Via Bernardo De Muro", 1, "S2", 6, 19, -171, -419, 1],
  ["way/424882294", "Via Bernardo De Muro", 2, "S2", 6, 19, -224, -460, 1],
  ["way/424882376", "Via Bernardo De Muro", 3, "S2", 6, 19, -190, -473, 1],
  ["way/336026700", "Via Camillo Pilotto", 1, "S2", 10, 31, -63, -156, 4],
  ["way/336026769", "Via Camillo Pilotto", 1, "S2", 16, 49, 3, -203, 5],
  ["way/336026774", "Via Camillo Pilotto", 2, "S2", 9, 28, 11, -249, 3],
  ["way/336026092", "Via Camillo Pilotto", 3, "S2", 10, 31, -23, -302, 4],
  ["way/336026772", "Via Camillo Pilotto", 4, "S2", 9, 28, 71, -243, 3],
  ["way/336026771", "Via Camillo Pilotto", 5, "S2", 9, 28, 105, -267, 3],
  ["way/423655799", "Via Cesare Badiali", 1, "S2", 6, 19, -173, -385, 1],
  ["way/423655714", "Via Cesare Badiali", 2, "S2", 15, 46, -232, -405, 5],
  ["way/424094735", "Via Cesarino Dondini", 0, "S2", 6, 19, -122, -314, 1],
  ["way/424094684", "Via Ezio Pinza", 0, "S2", 12, 37, -129, -250, 4],
  ["way/575912302", "Via Gianna Pederzini", 0, "S2", 2, 7, 73, -598, 1],
  ["way/336026770", "Via Giovanni Boccomini", 0, "S2", 13, 40, 134, -187, 4],
  ["way/424882554", "Via Giuseppe De Marini", 1, "S2", 14, 43, -72, -505, 4],
  ["way/428263871", "Via Giuseppe De Marini", 2, "S2", 7, 22, -14, -519, 1],
  ["way/553831725", "Via Giuseppe De Marini", 3, "S2", 7, 22, -18, -485, 1],
  ["way/553831726", "Via Giuseppe De Marini", 4, "S2", 7, 22, 6, -430, 1],
  ["way/428264084", "Via Giuseppe De Marini", 5, "S2", 15, 46, 62, -478, 5],
  ["way/395549551", "Via Pian di Sco", 1, "S2", 8, 25, -27, 193, 2, "Palazzo dell'ABC"],
  ["way/395549558", "Via Pian di Sco", 2, "S2", 9, 28, -9, 192, 3],
  ["way/395549555", "Via Pian di Sco", 3, "S2", 9, 28, 29, 110, 3],
  ["way/395549554", "Via Pian di Sco", 4, "S2", 8, 25, -1, 101, 2],
  ["way/336024252", "Via Sorelle Tetrazzini", 1, "S2", 15, 46, 358, -260, 5],
  ["way/336024251", "Via Sorelle Tetrazzini", 2, "S2", 15, 46, 315, -261, 5],
  ["way/336024207", "Via Sorelle Tetrazzini", 3, "S2", 15, 46, 365, -189, 5],
  ["way/336024253", "Via Sorelle Tetrazzini", 4, "S2", 15, 46, 296, -203, 5],
  ["way/336025237", "Via Virgilio Talli", 1, "S2", 10, 31, -6, -31, 4],
  ["way/336025135", "Via Virgilio Talli", 2, "S2", 11, 34, 146, -42, 4],
  ["way/336025136", "Via Virgilio Talli", 2, "S2", 8, 25, 233, 12, 2],
  ["way/336024656", "Via dei Colli della Serpentara", 1, "S2", 9, 28, 504, -203, 2],
  ["way/336024655", "Via dei Colli della Serpentara", 2, "S2", 9, 28, 503, -222, 2],
  ["way/336024660", "Via dei Colli della Serpentara", 3, "S2", 9, 28, 497, -240, 2],
  ["way/336024658", "Via dei Colli della Serpentara", 4, "S2", 9, 28, 490, -254, 2],
  ["way/336024652", "Via dei Colli della Serpentara", 5, "S2", 9, 28, 503, -184, 2],
  ["way/336024654", "Via dei Colli della Serpentara", 6, "S2", 9, 28, 498, -165, 2],
  ["way/336024661", "Via dei Colli della Serpentara", 7, "S2", 9, 28, 489, -148, 2],
  ["way/336024653", "Via dei Colli della Serpentara", 8, "S2", 9, 28, 477, -133, 2],
  ["way/336024659", "Via dei Colli della Serpentara", 9, "S2", 9, 28, 463, -120, 2],
  ["way/336024662", "Via dei Colli della Serpentara", 10, "S2", 9, 28, 446, -111, 2],
  ["way/336024665", "Via dei Colli della Serpentara", 11, "S2", 9, 28, 428, -105, 3],
  ["way/336024657", "Via dei Colli della Serpentara", 12, "S2", 9, 28, 409, -103, 2],
  ["way/336024663", "Via dei Colli della Serpentara", 13, "S2", 9, 28, 390, -104, 2],
  ["way/336024651", "Via dei Colli della Serpentara", 14, "S2", 9, 28, 371, -109, 2],
  ["way/336024664", "Via dei Colli della Serpentara", 15, "S2", 9, 28, 356, -117, 2],
  ["way/336025108", "Via dei Colli della Serpentara", 16, "S2", 8, 25, 596, -211, 3],
  ["way/336025107", "Via dei Colli della Serpentara", 17, "S2", 8, 25, 593, -137, 3],
  ["way/336025106", "Via dei Colli della Serpentara", 18, "S2", 8, 25, 551, -93, 2],
  ["way/336025105", "Via dei Colli della Serpentara", 19, "S2", 9, 28, 533, -30, 4],
  ["way/336024189", "Via dei Colli della Serpentara", 20, "S2", 9, 28, 322, -120, 2],
  ["way/336024187", "Via dei Colli della Serpentara", 21, "S2", 9, 28, 311, -130, 2],
  ["way/336024188", "Via dei Colli della Serpentara", 22, "S2", 9, 28, 302, -142, 2],
  ["way/336024190", "Via dei Colli della Serpentara", 23, "S2", 9, 28, 295, -154, 2],
  ["way/594233246", "Via Gennaro Pasquariello", 0, "S1", 3, 11, -126, 65, 0, "Palareny"],
  ["relation/5939082", "Viale Lina Cavalieri", 0, "S1", 4, 33, -105, 6, 0, "Chiesa di Sant'Ugo"],
  ["relation/12039637", "Piazza Marianna Benti Bulgarelli", 0, "S2", 1, 5, 159, -154, 0, "Mercato Serpentara II"],
  ["way/336026773", "Piazza Marianna Benti Bulgarelli", 0, "S2", 1, 4, 85, -165, 0],
  ["way/421971051", "Via Camillo Pilotto", 0, "S2", 2, 7, 181, -315, 0],
  ["way/776573239", "Via Camillo Pilotto", 0, "S2", 1, 4, 223, -244, 0, "III Gruppo Nomentano Polizia Locale di Roma Capitale"],
  ["way/336024667", "Via dei Colli della Serpentara", 0, "S2", 1, 4, 409, -86, 0, "Galleria commerciale"],
  ["way/336024666", "Via dei Colli della Serpentara", 0, "S2", 1, 4, 362, -94, 0, "Galleria commerciale"],
  ["way/336024650", "Via dei Colli della Serpentara", 0, "S2", 1, 4, 385, -87, 0, "Galleria commerciale"],
  ["way/886488638", "Via Flavio Andò", 0, "S2", 2, 8, 217, -212, 0],
  ["way/1545408174", "Via Sorelle Tetrazzini", 0, "S2", 2, 7, 422, -263, 0],
  ["way/422040196", "Viale Titina De Filippo", 0, "S2", 1, 5, -129, -543, 0, "Distributore IP"],
  ["way/525212595", "Viale Titina De Filippo", 0, "S2", 2, 7, -13, -594, 0],
  ["way/395544103", "Piazza Antonio Fradeletto", 0, "bordo", 3, 10, 206, 591, 0, "Chiesa di Santa Maria della Speranza"],
  ["way/395313898", "Piazza Filattiera", 0, "bordo", 6, 19, -166, 661, 0],
  ["way/395313899", "Piazza Filattiera", 0, "bordo", 6, 19, -120, 589, 0],
  ["way/395313903", "Piazza Filattiera", 0, "bordo", 6, 19, -143, 624, 0],
  ["way/395544077", "Piazza Filattiera", 0, "bordo", 6, 19, -55, 597, 0],
  ["way/395554657", "Piazza Ottaviano Vimercati", 0, "bordo", 9, 28, 484, 610, 0],
  ["way/776788502", "Piazza Ottaviano Vimercati", 0, "bordo", 1, 4, 380, 572, 0, "Sake"],
  ["way/121785265", "Piazza Vinci", 0, "bordo", 8, 25, -324, 643, 0],
  ["way/121785269", "Piazza Vinci", 0, "bordo", 8, 25, -231, 457, 0],
  ["way/121785270", "Piazza Vinci", 0, "bordo", 8, 25, -263, 546, 0],
  ["way/121785272", "Piazza Vinci", 0, "bordo", 8, 25, -237, 517, 0],
  ["way/121785274", "Piazza Vinci", 0, "bordo", 8, 25, -304, 611, 0],
  ["way/121785276", "Piazza Vinci", 0, "bordo", 8, 25, -283, 579, 0],
  ["way/395564843", "Piazza dell'Ateneo Salesiano", 0, "bordo", 8, 25, 321, 481, 0],
  ["way/395564868", "Piazza dell'Ateneo Salesiano", 0, "bordo", 8, 25, 360, 491, 0],
  ["way/121785474", "Via Agliana", 0, "bordo", 8, 25, -203, 608, 0],
  ["way/425286549", "Via Alfredo Sainati", 0, "bordo", 8, 25, -245, -576, 0],
  ["way/395564823", "Via Angelo Annaratone", 0, "bordo", 6, 19, 363, 226, 0],
  ["way/395564828", "Via Angelo Annaratone", 0, "bordo", 6, 19, 350, 264, 0],
  ["way/395564832", "Via Angelo Annaratone", 0, "bordo", 6, 19, 400, 276, 0],
  ["way/395564844", "Via Angelo Annaratone", 0, "bordo", 6, 19, 414, 238, 0],
  ["way/121785273", "Via Casole d'Elsa", 0, "bordo", 8, 25, -158, 500, 0],
  ["way/395554660", "Via Claudio Treves", 0, "bordo", 8, 25, 326, 566, 0],
  ["way/395554661", "Via Claudio Treves", 0, "bordo", 8, 25, 363, 576, 0],
  ["way/395554662", "Via Claudio Treves", 0, "bordo", 8, 25, 350, 635, 0],
  ["way/395554663", "Via Claudio Treves", 0, "bordo", 8, 25, 340, 676, 0],
  ["way/395554665", "Via Claudio Treves", 0, "bordo", 6, 19, 319, 607, 0],
  ["way/395554668", "Via Claudio Treves", 0, "bordo", 6, 19, 284, 633, 0],
  ["way/395554672", "Via Claudio Treves", 0, "bordo", 6, 19, 292, 600, 0],
  ["way/395554673", "Via Claudio Treves", 0, "bordo", 6, 19, 265, 593, 0],
  ["way/395554674", "Via Claudio Treves", 0, "bordo", 6, 19, 304, 671, 0],
  ["way/395554675", "Via Claudio Treves", 0, "bordo", 6, 19, 311, 640, 0],
  ["way/395554679", "Via Claudio Treves", 0, "bordo", 8, 25, 354, 599, 0],
  ["way/1159364444", "Via Erminia Frezzolini", 0, "bordo", 2, 7, -809, -372, 0],
  ["relation/5939362", "Via Filippo Cordova", 0, "bordo", 6, 19, 603, 652, 0],
  ["relation/5939363", "Via Filippo Cordova", 0, "bordo", 6, 19, 640, 674, 0],
  ["way/220567561", "Via Francesco Antonio Cerreta", 0, "bordo", 1, 4, 585, 242, 0],
  ["relation/5939081", "Via Francesco Cocco Ortu", 0, "bordo", 6, 19, 169, 395, 0],
  ["way/395544073", "Via Francesco Cocco Ortu", 0, "bordo", 6, 19, 186, 559, 0],
  ["way/395549544", "Via Francesco Cocco Ortu", 0, "bordo", 6, 19, 261, 400, 0],
  ["way/395554659", "Via Francesco Cocco Ortu", 0, "bordo", 8, 25, 277, 554, 0],
  ["way/395554667", "Via Francesco Cocco Ortu", 0, "bordo", 6, 19, 257, 626, 0],
  ["way/395554669", "Via Francesco Cocco Ortu", 0, "bordo", 6, 19, 248, 659, 0],
  ["way/395564830", "Via Francesco Cocco Ortu", 0, "bordo", 6, 19, 341, 306, 0],
  ["way/395564837", "Via Francesco Cocco Ortu", 0, "bordo", 6, 19, 331, 350, 0],
  ["way/395564840", "Via Francesco Cocco Ortu", 0, "bordo", 8, 25, 287, 470, 0],
  ["way/553831729", "Via Francesco Cocco Ortu", 0, "bordo", 6, 19, 380, 168, 0],
  ["way/395564822", "Via Francesco Pais Serra", 0, "bordo", 6, 19, 321, 392, 0],
  ["way/395564834", "Via Francesco Pais Serra", 0, "bordo", 6, 19, 370, 403, 0],
  ["way/395564847", "Via Francesco Pais Serra", 0, "bordo", 6, 19, 365, 441, 0],
  ["way/395564874", "Via Francesco Pais Serra", 0, "bordo", 6, 19, 316, 429, 0],
  ["way/553831772", "Via Franco Enriquez", 0, "bordo", 6, 19, 799, -180, 0],
  ["way/553831773", "Via Franco Enriquez", 0, "bordo", 6, 19, 781, -133, 0],
  ["way/395549549", "Via Gaetano Martino", 0, "bordo", 2, 7, 311, 138, 0],
  ["way/553831728", "Via Gaetano Martino", 0, "bordo", 6, 19, 161, 139, 0],
  ["way/553831730", "Via Gaetano Martino", 0, "bordo", 6, 19, 389, 118, 0],
  ["way/553831731", "Via Gaetano Martino", 0, "bordo", 6, 19, 429, 127, 0],
  ["way/553831734", "Via Gaetano Martino", 0, "bordo", 6, 19, 462, 134, 0],
  ["way/553831735", "Via Gaetano Martino", 0, "bordo", 6, 19, 497, 145, 0],
  ["relation/5939083", "Via Gaetano Zirardini", 0, "bordo", 2, 7, 248, 146, 0],
  ["way/395549545", "Via Gaetano Zirardini", 0, "bordo", 6, 19, 53, 302, 0],
  ["way/395549546", "Via Gaetano Zirardini", 0, "bordo", 6, 19, 297, 231, 0],
  ["way/395549548", "Via Gaetano Zirardini", 0, "bordo", 8, 25, 135, 322, 0],
  ["way/395549550", "Via Gaetano Zirardini", 0, "bordo", 6, 19, 80, 265, 0],
  ["way/395549553", "Via Gaetano Zirardini", 0, "bordo", 2, 7, 161, 275, 0],
  ["way/395549557", "Via Gaetano Zirardini", 0, "bordo", 6, 19, 161, 289, 0],
  ["way/395549559", "Via Gaetano Zirardini", 0, "bordo", 6, 19, 178, 307, 0],
  ["way/395549564", "Via Gaetano Zirardini", 0, "bordo", 6, 19, 158, 321, 0],
  ["way/336023902", "Via Giacomo Brodolini", 0, "bordo", 3, 10, 681, 302, 0],
  ["way/336023908", "Via Giacomo Brodolini", 0, "bordo", 6, 19, 642, 263, 0],
  ["way/336023910", "Via Giacomo Brodolini", 0, "bordo", 3, 10, 785, 412, 0],
  ["way/553831777", "Via Giulio Rubini", 0, "bordo", 6, 19, 572, 356, 0],
  ["way/553831779", "Via Giulio Rubini", 0, "bordo", 6, 19, 572, 393, 0],
  ["way/553831782", "Via Giulio Rubini", 0, "bordo", 8, 25, 561, 442, 0],
  ["way/553831784", "Via Giulio Rubini", 0, "bordo", 6, 19, 624, 502, 0],
  ["way/553831785", "Via Giulio Rubini", 0, "bordo", 6, 19, 652, 510, 0],
  ["way/553831786", "Via Giulio Rubini", 0, "bordo", 6, 19, 551, 487, 0],
  ["way/553831787", "Via Giulio Rubini", 0, "bordo", 6, 19, 562, 513, 0],
  ["way/553831788", "Via Giulio Rubini", 0, "bordo", 6, 19, 585, 531, 0],
  ["way/553831790", "Via Giulio Rubini", 0, "bordo", 8, 25, 629, 540, 0],
  ["way/395554670", "Via Giuseppe Prina", 0, "bordo", 6, 19, 275, 665, 0],
  ["way/220567560", "Via Luigi Vannucchi", 0, "bordo", 6, 19, 798, 224, 0],
  ["relation/4753767", "Via Mauro Morrone", 0, "bordo", 6, 19, 722, 523, 0],
  ["way/336023903", "Via Mauro Morrone", 0, "bordo", 3, 10, 652, 417, 0],
  ["way/336023904", "Via Mauro Morrone", 0, "bordo", 3, 10, 737, 431, 0],
  ["way/553831778", "Via Mauro Morrone", 0, "bordo", 6, 19, 616, 381, 0],
  ["way/553831780", "Via Mauro Morrone", 0, "bordo", 6, 19, 614, 413, 0],
  ["way/553831781", "Via Mauro Morrone", 0, "bordo", 6, 19, 625, 448, 0],
  ["way/553831783", "Via Mauro Morrone", 0, "bordo", 6, 19, 587, 472, 0],
  ["way/395313893", "Via Pian di Sco", 0, "bordo", 6, 19, -93, 437, 0],
  ["way/395313894", "Via Pian di Sco", 0, "bordo", 8, 25, -88, 498, 0],
  ["way/395544068", "Via Pian di Sco", 0, "bordo", 6, 19, -33, 401, 0],
  ["way/395544070", "Via Pian di Sco", 0, "bordo", 6, 19, -34, 444, 0],
  ["way/395544072", "Via Pian di Sco", 0, "bordo", 8, 25, -34, 567, 0],
  ["way/395544075", "Via Pian di Sco", 0, "bordo", 6, 19, -38, 532, 0],
  ["way/395544098", "Via Pian di Sco", 0, "bordo", 6, 19, -12, 492, 0],
  ["way/395544056", "Via Podenzana", 0, "bordo", 6, 19, -22, 624, 0],
  ["way/395544059", "Via Podenzana", 0, "bordo", 6, 19, 48, 618, 0],
  ["way/395544063", "Via Podenzana", 0, "bordo", 6, 19, 28, 637, 0],
  ["way/395544066", "Via Podenzana", 0, "bordo", 6, 19, 9, 655, 0],
  ["way/395544067", "Via Podenzana", 0, "bordo", 6, 19, 20, 587, 0],
  ["way/395544074", "Via Podenzana", 0, "bordo", 6, 19, 0, 606, 0],
  ["relation/5939323", "Via Rodolfo Morandi", 0, "bordo", 8, 25, 419, 496, 0],
  ["way/395564857", "Via Rodolfo Morandi", 0, "bordo", 6, 19, 437, 460, 0],
  ["way/336023901", "Via Salvatore Scoca", 0, "bordo", 3, 10, 663, 340, 0],
  ["way/336023905", "Via Salvatore Scoca", 0, "bordo", 3, 10, 685, 386, 0],
  ["way/336023906", "Via Salvatore Scoca", 0, "bordo", 3, 10, 727, 353, 0],
  ["way/336023907", "Via Salvatore Scoca", 0, "bordo", 6, 19, 614, 294, 0],
  ["way/336023909", "Via Salvatore Scoca", 0, "bordo", 3, 10, 759, 383, 0],
  ["way/553831775", "Via Salvatore Scoca", 0, "bordo", 8, 25, 582, 314, 0],
  ["way/553831776", "Via Salvatore Scoca", 0, "bordo", 6, 19, 618, 349, 0],
  ["way/395564821", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 423, 406, 0],
  ["way/395564824", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 380, 361, 0],
  ["way/395564825", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 391, 319, 0],
  ["way/395564827", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 413, 444, 0],
  ["way/395564833", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 466, 225, 0],
  ["way/395564835", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 451, 266, 0],
  ["way/395564839", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 418, 196, 0],
  ["way/395564841", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 482, 183, 0],
  ["way/395564842", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 432, 365, 0],
  ["way/395564862", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 452, 299, 0],
  ["way/395564866", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 447, 325, 0],
  ["way/553831732", "Via Ubaldino Peruzzi", 0, "bordo", 6, 19, 428, 160, 0],
  ["way/395564826", "Via Ugo della Seta", 0, "bordo", 6, 19, 451, 396, 0],
  ["way/395564829", "Via Ugo della Seta", 0, "bordo", 6, 19, 492, 222, 0],
  ["way/395564831", "Via Ugo della Seta", 0, "bordo", 8, 25, 474, 310, 0],
  ["way/395564838", "Via Ugo della Seta", 0, "bordo", 6, 19, 512, 185, 0],
  ["way/395564853", "Via Ugo della Seta", 0, "bordo", 6, 19, 444, 429, 0],
  ["way/395564863", "Via Ugo della Seta", 0, "bordo", 6, 19, 459, 367, 0],
  ["way/395564864", "Via Ugo della Seta", 0, "bordo", 6, 19, 480, 264, 0],
  ["way/776788496", "Via Ugo della Seta", 0, "bordo", 1, 4, 543, 260, 0, "Pensieri in Fiore di Massimo;Pensieri in fiore di Massimo"],
  ["way/121785261", "Via Uzzano", 0, "bordo", 8, 25, -185, 415, 0],
  ["way/395313891", "Via Uzzano", 0, "bordo", 6, 19, -91, 400, 0],
  ["way/395564860", "Via dell'Ateneo Salesiano", 0, "bordo", 1, 4, 732, 660, 0],
  ["way/395544053", "Via di Santa Maria della Speranza", 0, "bordo", 6, 19, 110, 655, 0],
  ["way/395544057", "Via di Santa Maria della Speranza", 0, "bordo", 8, 25, 87, 627, 0],
  ["way/395544060", "Via di Santa Maria della Speranza", 0, "bordo", 6, 19, 11, 537, 0],
  ["way/395544062", "Via di Santa Maria della Speranza", 0, "bordo", 6, 19, 70, 600, 0],
  ["way/395544076", "Via di Santa Maria della Speranza", 0, "bordo", 8, 25, 48, 534, 0],
  ["way/395549547", "Via di Santa Maria della Speranza", 0, "bordo", 6, 19, 111, 374, 0],
  ["way/395549552", "Via di Santa Maria della Speranza", 0, "bordo", 6, 19, 80, 424, 0],
  ["way/395549561", "Via di Santa Maria della Speranza", 0, "bordo", 6, 19, 21, 332, 0],
  ["way/395549563", "Via di Santa Maria della Speranza", 0, "bordo", 8, 25, 125, 461, 0],
  ["way/600654595", "Via di Santa Maria della Speranza", 0, "bordo", 6, 19, 51, 368, 0],
];

// Numeri civici veri, dal più basso al più alto (OpenStreetMap, dicembre 2026):
// solo dove sono segnati sull'edificio o ce ne sono almeno due della stessa via.
const PACC = 'Via Gaspare Pacchiarotti', CIVICI = {
  'way/336028096': [PACC, 1, 35], 'way/336028094': [PACC, 2, 34], 'way/336028803': [PACC, 40, 46], 'way/121786218': [PACC, 41, 71],
  'way/121786206': [PACC, 48, 78], 'way/121786207': [PACC, 75, 105], 'way/121786215': [PACC, 80, 114], 'way/121786216': [PACC, 107, 139],
  'way/121786217': [PACC, 116, 146], 'way/336030472': ['Piazza Fernando De Lucia', 100, 110], 'way/336028097': ['Via Nicola Maldacea', 2, 26],
  'way/121786210': ['Via Luigi Lablache', 4, 42], 'way/121786213': ['Via Luigi Lablache', 13, 41],
  'way/336026700': ['Via Virgilio Talli', 170, 170], 'way/336025135': ['Via Virgilio Talli', 141, 141],
  'way/336026935': ['Via Gennaro Pasquariello', 27, 27], 'way/424094684': ['Via Ezio Pinza', 6, 6],
};

// I palazzi del Semicerchio, attorno al Parco Angelo Musco (servono all'impresa «Tutto il Semicerchio»).
const SEMI = new Set([
  '336024187', '336024188', '336024189', '336024190', '336024651', '336024652', '336024653', '336024654', '336024655', '336024656',
  '336024657', '336024658', '336024659', '336024660', '336024661', '336024662', '336024663', '336024664', '336024665',
].map((i) => 'way/' + i));

export const hashId = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

// Regole della casa: cambiano la fisica per tutti e due i giocatori.
// g = gravità, wind = vento laterale (m/s²), e = rimbalzo del tavolo,
// mu = attrito del tavolo, ts = velocità del gioco, dark = luci spente.
export const LAWS = {
  vento:    { id: 'vento', name: 'Tramontana', text: 'Vento di traverso: tutte le palle curvano dallo stesso lato.', env: { wind: 1.5 }, col: '#8fd8ff' },
  luna:     { id: 'luna', name: 'Gravità lunare', text: 'La palla pesa meno: vola alta e lenta, e rimbalza lunga.', env: { g: 0.68 }, col: '#d9d4ff' },
  piombo:   { id: 'piombo', name: 'Palla di piombo', text: 'La palla cade prima del solito: tirala un po\' più alta.', env: { g: 1.3 }, col: '#ff9f43' },
  turbo:    { id: 'turbo', name: 'Turbo', text: 'Tutto va il 14% più veloce.', env: { ts: 1.14 }, col: '#ff4d6d' },
  bagnato:  { id: 'bagnato', name: 'Tavolo bagnato', text: 'Ha appena piovuto: la palla scivola e gli effetti contano meno.', env: { mu: 0.3, e: 0.96 }, col: '#4cc9f0' },
  molla:    { id: 'molla', name: 'Tavolo a molla', text: 'La palla rimbalza molto in alto: buono per schiacciare.', env: { e: 1.07 }, col: '#b8ff3c' },
  blackout: { id: 'blackout', name: 'Blackout', text: 'È saltata la corrente: si vede poco, ma la palla brilla.', env: { dark: 1 }, col: '#c77dff' },
};
// Il palazzo più speciale della mappa: si riconosce da lontano, ha il suo
// sfidante e la sua racchetta (impresa «Il 170»).
export const GEM = 'way/336026700';
// Il Consolato: la casa di chi non abita alla Serpentara. È un palazzo vero, ma
// l'idea è inventata. Per spostarlo basta cambiare codice qui e nome nella tabella.
export const CONSOLE = 'way/336030222';
const SIGN = { [CONSOLE]: 'CONSOLATO', 'way/395549551': 'ABC' };
Object.setPrototypeOf(LAWS, null);                 // i nomi arrivano anche da altri giocatori: solo le voci vere
const LAW_IDS = Object.keys(LAWS), LAW_P = [0, 0, 0.45, 0.7, 0.9, 1];

export const GRADES = ['', 'I', 'II', 'III', 'IV', 'V'];
const GRADE_CPU = [null,
  { base: 'facile', style: {}, win: 5 },
  { base: 'facile', style: { mix: 0.5 }, win: 5 },
  { base: 'normale', style: {}, win: 7 },
  { base: 'normale', style: { mix: 0.55 }, win: 7 },
  { base: 'difficile', style: { move: 0.3, spin: 1.12, power: 1.05 }, win: 7 },
];
// modi di giocare di chi difende: ogni palazzo ha il suo
const TEMPERS = [
  { name: 'Difensore', desc: 'Rimanda tutto: il punto lo devi chiudere tu.', style: { block: 0.5, move: 0.4 } },
  { name: 'Angolista', desc: 'Gioca sempre vicino ai bordi.', style: { aim: 0.84, side: 0.4 } },
  { name: 'Effettista', desc: 'Tanto effetto su ogni palla: guarda il colore della scia.', style: { spin: 1.25, side: 0.7, chop: 0.25 } },
  { name: 'Picchiatore', desc: 'Tira forte e schiaccia appena può.', style: { power: 1.1, smash: 1, err: 0.012 } },
  { name: 'Regolarista', desc: 'Sbaglia poco e non ha fretta.', style: {} },
  { name: 'Tattico', desc: 'Alterna smorzate e accelerazioni.', style: { drop: 0.28, aim: 0.7 } },
];
const TABLES = ['#1a0f3c', '#0f1745', '#0b2a24', '#2a1238', '#331022', '#101c3a'];
const PAIR = { S1: [['#ff3dcb', '#8a5cff'], ['#ff6a8a', '#ffb35c'], ['#ff3dcb', '#2ef2ff']], S2: [['#2ef2ff', '#8a5cff'], ['#2ef2ff', '#b8ff3c'], ['#2ef2ff', '#ff3dcb']] };

export const PALAZZI = ROWS.map(([id, via0, num0, zona, piani, h, x, z, grado, nome]) => {
  const C = CIVICI[id], via = C ? C[0] : via0, num = C ? 0 : num0, civ = C ? (C[1] === C[2] ? `${C[1]}` : `${C[1]}-${C[2]}`) : '';
  const k = hashId(id), p = { id, via, num, civ, semi: SEMI.has(id), zona, piani, h, x, z, grado, nome: nome || '', play: grado > 0, k };
  p.name = nome || (civ ? `${via} ${civ}` : num ? `${via}, palazzo ${num}` : via);
  p.short = nome || `${via.replace(/^Via (dei |della )?/, 'V. ').replace(/^Piazza /, 'P.za ')} ${civ || num || ''}`.trim();
  if (p.play) {
    const g = GRADE_CPU[grado], t = TEMPERS[(k >>> 8) % TEMPERS.length], s = { ...g.style };
    for (const [n, v] of Object.entries(t.style)) s[n] = n === 'power' || n === 'spin' ? (s[n] || 1) * v : n === 'move' || n === 'err' ? (s[n] || 0) + v : v;
    if (grado === 1) { delete s.power; delete s.aim; }        // i primi palazzi restano facili per davvero
    p.cpu = { base: g.base, style: s, win: g.win, name: t.name, desc: t.desc };
    p.law = (k >>> 16) % 100 < LAW_P[grado] * 100 ? LAWS[LAW_IDS[(k >>> 4) % LAW_IDS.length]] : null;
    p.col = PAIR[zona][(k >>> 12) % 3]; p.table = TABLES[(k >>> 20) % TABLES.length];
    // in una casa ci si abita: i palazzi bassi senza nome restano da conquistare e basta
    p.casa = piani > 2;
    if (id === CONSOLE) Object.assign(p, { cons: true, col: ['#2ef2ff', '#b8ff3c'] });
    if (id === GEM) Object.assign(p, { gem: true, col: ['#ffc53d', '#2ef2ff'], table: '#241a06', law: null, cpu: { base: 'difficile', style: { ease: 0.25, move: 0.3, spin: 1.15, power: 1.05, aim: 0.8, side: 0.3 }, win: 11, name: 'Il Custode', desc: 'Dieci piani di guardia. Sa fare tutto e non regala niente: qui si gioca a 11.' } });
  }
  return p;
});
export const PLAY = PALAZZI.filter((p) => p.play);
export const HOMES = PLAY.filter((p) => p.casa);
export const SEMICERCHIO = PLAY.filter((p) => p.semi);
const BY = new Map(PALAZZI.map((p) => [p.id, p]));
export const palazzoById = (id) => BY.get(id);
export const STREETS = [...new Set(PLAY.map((p) => p.via))].sort((a, b) => a.localeCompare(b, 'it'));
export const onStreet = (via) => PLAY.filter((p) => p.via === via);

// Vicini: i quattro più vicini di ognuno (reciproci) e, se restano gruppi
// staccati, un collegamento tra i due palazzi più vicini dei gruppi.
export const NEAR = new Map(PLAY.map((p) => [p.id, new Set()]));
{
  const d2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2, link = (a, b) => { NEAR.get(a.id).add(b.id); NEAR.get(b.id).add(a.id); };
  for (const p of PLAY) PLAY.filter((q) => q !== p).sort((a, b) => d2(p, a) - d2(p, b)).slice(0, 4).forEach((q) => link(p, q));
  for (;;) {
    const seen = new Set([PLAY[0].id]), todo = [PLAY[0].id];
    while (todo.length) for (const q of NEAR.get(todo.pop())) if (!seen.has(q)) { seen.add(q); todo.push(q); }
    if (seen.size === PLAY.length) break;
    let best = null, bd = 1e12;
    for (const a of PLAY) if (seen.has(a.id)) for (const b of PLAY) if (!seen.has(b.id)) { const d = d2(a, b); if (d < bd) { bd = d; best = [a, b]; } }
    link(...best);
  }
}

// Posto del campo sul tetto. Il campo è girato come i muri del palazzo, centrato
// sul tetto e appoggiato alla parte piana: i vani degli ascensori che finirebbero
// sotto non si disegnano. Tra i posti buoni vince quello con la vista libera e il
// quartiere davanti. b = l'edificio nel modello (world.palazzi).
const HX = 8.3, HZ = 10.8;                       // mezza piattaforma, in metri
export function roofSite(world, p, b) {
  const dir = b.dir || 0, on = world.roofOf(b.n), base = on.main, C = Math.cos(dir), S = Math.sin(dir), best = { score: -1e9, x: b.x, z: b.z, yaw: dir, y: base + 0.5, bad: 0 };
  // a, d = punto visto dai muri del palazzo; other = quota del tetto accanto in quel punto
  const X = (a, d) => b.x + a * C - d * S, Z = (a, d) => b.z + a * S + d * C, other = (a, d) => { const n = world.palazzoAt(X(a, d), Z(a, d)); return n && n !== b.n ? (Math.abs(world.palazzi[n - 1].top - base) < 6 ? world.roofOf(n).map(X(a, d), Z(a, d)) : world.palazzi[n - 1].top) : -1e9; };
  for (const turn of [0, 1]) {
    // u = lato del campo, v = verso chi gioca
    const A = (u, v) => (turn ? -v : u), E = (u, v) => (turn ? u : v), roof = (u, v) => on.at(A(u, v), E(u, v)), near = (u, v) => other(A(u, v), E(u, v));
    // quanto del campo poggia sul tetto, quanto sporge da una parte più che dall'altra, che cosa c'è sotto
    const rate = (cu, cv) => {
      let k = 0, n = 0, mu = 0, mv = 0, y = base - 5, off = 0;
      for (let u = -HX; u <= HX + 0.1; u += HX / 4) for (let v = -HZ; v <= HZ + 0.1; v += HZ / 5) {
        n++; const h = roof(cu + u, cv + v); if (h > -1e8) { k++; mu += u; mv += v; if (h < base + 1.3) { if (h > y) y = h; } else off += 0.1; continue; }
        // un tetto attaccato e alla stessa altezza regge anche lui; uno più alto entrerebbe nel campo
        const w = near(cu + u, cv + v); if (Math.abs(w - base) < 1.3) { k += 0.75; mu += u * 0.75; mv += v * 0.75; if (w > y) y = w; } else if (w > base + 3.6) off += 4; else if (w > base) off += 0.4;
      }
      // un vano tagliato a metà dal bordo del campo resterebbe aperto
      for (let v = -HZ; v <= HZ; v += 1.8) for (const u of [-HX - 0.9, HX + 0.9]) if (roof(cu + u, cv + v) > base + 1.3 && roof(cu + u * 0.8, cv + v) > base + 1.3) off += 0.8;
      for (let u = -HX; u <= HX; u += 1.7) for (const v of [-HZ - 0.9, HZ + 0.9]) if (roof(cu + u, cv + v) > base + 1.3 && roof(cu + u, cv + v * 0.84) > base + 1.3) off += 0.8;
      return k ? { cu, cv, y, q: k / n * 40 - Math.abs(mu / k) * 1.5 - Math.abs(mv / k) * 0.8 - off - Math.hypot(cu, cv) * 0.03 } : null;
    };
    let L = []; for (let u = -60; u <= 60; u += 3) for (let v = -60; v <= 60; v += 3) if (roof(u, v) > -1e8) { const r = rate(u, v); if (r) L.push(r); }
    L = L.sort((x, y) => y.q - x.q).slice(0, 12).map((r) => { for (const d of [1.5, 0.8]) for (let ok = true; ok;) { ok = false; for (const [i, j] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { const q = rate(r.cu + i, r.cv + j); if (q && q.q > r.q + 1e-6) { r = q; ok = true; } } } return r; });
    for (const r of L) for (const back of [0, 1]) {
      const g = back ? -1 : 1, y = r.y + 0.5, at = (u, v) => { const i = r.cu + g * u, j = r.cv + g * v; return Math.max(0, Math.max(roof(i, j), near(i, j)) - y); }; let bad = 0;
      for (let v = 12; v <= 34; v += 3) for (const u of [-3, 0, 3]) { const h = at(u, v); bad += h > 4.5 ? (v < 20 ? 0.7 : 0.35) : h > 1 ? 0.08 : 0; }          // da qui arriva la telecamera
      for (let v = -13; v >= -46; v -= 5.5) for (const u of [-6, 0, 6]) if (at(u * (1 - v / 40), v) > 4.5) bad += 0.45;    // la vista
      const yaw = dir + turn * Math.PI / 2 + back * Math.PI, x = X(A(r.cu, r.cv), E(r.cu, r.cv)), z = Z(A(r.cu, r.cv), E(r.cu, r.cv)), dx = -60 - x, dz = -140 - z, l = Math.hypot(dx, dz) || 1, score = r.q - bad * 4 + (Math.sin(yaw) * dx - Math.cos(yaw) * dz) / l * 3;
      if (score > best.score) Object.assign(best, { score, x, z, yaw, y, bad });
    }
  }
  return best;
}
// il palazzo come campo da gioco, nello stesso formato dei luoghi
export function roofPlace(world, p) {
  const b = world && world.ready && world.byId(p.id), site = b ? roofSite(world, p, b) : { x: p.x, z: p.z, yaw: 0 };
  return { id: 'tetto-' + p.id, name: p.name, zona: p.zona, col: p.col, table: p.table, roof: true, law: p.law,
    sign: SIGN[p.id] || p.nome ? SIGN[p.id] || p.nome.toUpperCase() : p.via.replace(/^(Via|Viale|Piazza|Largo) (dei |della |delle )?/, '').toUpperCase() + (p.civ || p.num ? ' ' + (p.civ || p.num) : ''), court: { x: site.x, z: site.z, yaw: site.yaw, y: b ? site.y : undefined } };
}
