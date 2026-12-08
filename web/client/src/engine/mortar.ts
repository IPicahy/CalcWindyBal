import { Language, MortarCalculationResult, MortarCharge, MortarProfile } from '../types/ballistics';

const G_STANDARD = 9.80665;
const G_SQUAD = 9.81;

/**
 * Official in-game Arma Reforger mortar firing tables ported from arma-mortar.com (v0.6.3a).
 * Each table row: [rangeM, elevMil, tofSec, dElevPer100mMil, dTofPer100mSec, wCrossMilPer10ms, wLongMPer10ms]
 * - 2B14 ("Podnos", 82mm) uses USSR WARSAW 6000-mil circle
 * - M252 (81mm NATO) uses NATO 6400-mil circle
 */
export const ARMA_REFORGER_MORTAR_TABLES: Record<string, Record<number, MortarCharge>> = {"reforger_2b14":{"0":{"charge":0,"v0":76,"minDist":50,"maxDist":500,"dispersion":13,"table":[[50,1456,15,44,0,169,9],[100,1411,15,46,0.1,82,9],[150,1365,14.9,47,0.1,55,9],[200,1319,14.8,50,0.2,42,10],[250,1269,14.6,51,0.2,33,11],[300,1218,14.4,58,0.3,28,11],[350,1160,14.1,64,0.4,24,12],[400,1097,13.7,72,0.5,21,13],[450,1025,13.2,101,0.8,18,13],[500,927,12.4,0,0,15,14]]},"1":{"charge":1,"v0":100,"minDist":100,"maxDist":800,"dispersion":21,"table":[[100,1446,19.5,27,0.1,215,18],[200,1392,19.4,28,0.1,99,19],[300,1336,19.2,29,0.1,64,20],[400,1276,18.9,31,0.1,44,22],[500,1213,18.6,35,0.2,35,24],[600,1142,18.1,40,0.3,28,26],[700,1060,17.4,48,0.4,25,27],[800,955,16.4,81,0.9,21,28]]},"2":{"charge":2,"v0":132,"minDist":200,"maxDist":1400,"dispersion":33,"table":[[200,1432,24.8,17,0,169,37],[300,1397,24.7,18,0,129,37],[400,1362,24.6,18,0.1,86,39],[500,1326,24.4,18,0.1,69,41],[600,1288,24.2,20,0.1,62,42],[700,1249,24,20,0.1,52,44],[800,1208,23.7,22,0.2,44,47],[900,1163,23.3,23,0.2,39,49],[1000,1115,22.9,26,0.3,36,50],[1100,1062,22.3,29,0.3,32,52],[1200,999,21.5,37,0.4,28,53],[1300,917,20.4,55,0.8,24,53],[1400,765,17.8,0,0,19,49]]},"3":{"charge":3,"v0":159,"minDist":300,"maxDist":1800,"dispersion":44,"table":[[300,1423,28.9,13,0,174,57],[400,1397,28.8,14,0.1,149,59],[500,1370,28.6,13,0.1,106,60],[600,1343,28.5,14,0,97,60],[700,1316,28.5,14,0.1,76,63],[800,1287,28.3,14,0.1,72,64],[900,1257,28.1,16,0.1,59,67],[1000,1227,27.9,16,0.2,54,69],[1100,1194,27.6,16,0.2,51,70],[1200,1160,27.2,18,0.2,44,73],[1300,1125,26.8,19,0.2,41,75],[1400,1085,26.4,22,0.3,37,77],[1500,1042,25.8,24,0.3,34,78],[1600,993,25.1,28,0.4,31,79],[1700,935,24.2,36,0.6,29,79],[1800,855,22.8,68,1.3,26,78]]},"4":{"charge":4,"v0":187,"minDist":400,"maxDist":2300,"dispersion":55,"table":[[400,1419,32.9,10,0,186,81],[500,1398,32.9,11,0.1,170,81],[600,1377,32.8,10,0.1,126,84],[700,1355,32.7,11,0.1,108,86],[800,1333,32.6,11,0.1,94,88],[900,1311,32.4,12,0.1,84,90],[1000,1288,32.2,12,0,81,90],[1100,1265,32.1,12,0.1,69,94],[1200,1240,31.8,13,0.1,67,94],[1300,1216,31.6,13,0.1,59,98],[1400,1189,31.3,14,0.1,57,98],[1500,1162,31,14,0.1,50,102],[1600,1134,30.7,15,0.2,45,104],[1700,1103,30.3,16,0.2,45,104],[1800,1071,29.8,17,0.2,41,106],[1900,1036,29.3,19,0.3,38,107],[2000,996,28.7,22,0.4,36,108],[2100,952,27.9,26,0.5,34,108],[2200,899,26.9,34,0.7,30,108],[2300,825,25.3,65,1.4,27,105]]}},"reforger_2b14_smoke":{"0":{"charge":0,"v0":71,"minDist":50,"maxDist":450,"dispersion":12,"table":[[50,1450,14.1,51,0.1,130,7],[100,1399,14,52,0.1,73,7],[150,1347,13.9,55,0.1,48,7],[200,1293,13.8,57,0.2,35,8],[250,1236,13.6,63,0.3,28,9],[300,1173,13.3,70,0.4,22,9],[350,1104,12.9,82,0.5,19,10],[400,1022,12.4,122,1,16,11],[450,904,11.4,0,0,13,11]]},"1":{"charge":1,"v0":96,"minDist":200,"maxDist":800,"dispersion":19,"table":[[200,1381,18.4,31,0.1,71,16],[300,1319,18.2,33,0.1,48,17],[400,1253,17.9,34,0.1,36,19],[500,1180,17.5,38,0.2,29,21],[600,1098,16.9,57,0.4,24,22],[700,995,16,67,0.7,20,23],[800,816,13.8,0,0,15,23]]},"2":{"charge":2,"v0":122,"minDist":300,"maxDist":1200,"dispersion":30,"table":[[300,1388,23.5,19,0.1,109,31],[400,1349,23.3,20,0,78,32],[500,1309,23.2,21,0.1,58,35],[600,1267,22.9,22,0.1,48,37],[700,1223,22.7,24,0.2,41,38],[800,1176,22.3,26,0.2,36,40],[900,1124,21.8,28,0.2,32,42],[1000,1066,21.3,32,0.4,29,43],[1100,996,20.4,40,0.5,25,45],[1200,906,19.2,64,0.9,22,45]]},"3":{"charge":3,"v0":148,"minDist":400,"maxDist":1700,"dispersion":40,"table":[[400,1387,27.3,15,0,125,48],[500,1358,27.2,15,0,88,50],[600,1328,27.1,15,0.1,73,50],[700,1297,26.9,16,0.1,67,53],[800,1265,26.7,16,0.1,55,55],[900,1231,26.5,17,0.2,49,48],[1000,1196,26.2,18,0.2,46,59],[1100,1160,25.8,20,0.2,40,61],[1200,1120,25.4,22,0.2,36,63],[1300,1077,24.9,24,0.3,33,65],[1400,1028,24.3,27,0.4,30,66],[1500,971,23.5,33,0.5,27,67],[1600,899,22.3,50,0.8,24,66],[1700,761,19.8,0,0,19,61]]}},"reforger_2b14_illum":{"1":{"charge":1,"v0":89,"minDist":100,"maxDist":600,"dispersion":15,"table":[[100,1422,16.4,40,0.1,260,28],[150,1381,16.3,42,0.1,174,29],[200,1340,16.2,43,0.1,145,30],[250,1297,16.1,45,0.2,113,31],[300,1252,15.9,48,0.2,89,34],[350,1205,15.7,52,0.3,76,34],[400,1152,15.4,58,0.4,66,37],[450,1095,15,65,0.5,58,38],[500,1032,14.5,83,0.7,51,39],[550,948,13.8,146,1.5,44,40],[600,813,12.3,0,0,37,39]]},"2":{"charge":2,"v0":120,"minDist":200,"maxDist":1100,"dispersion":28,"table":[[200,1417,23.6,21,0,333,75],[300,1375,23.5,22,0.1,231,78],[400,1331,23.3,23,0.1,175,80],[500,1284,23.1,24,0.1,150,82],[600,1235,22.8,25,0.2,12,85],[700,1183,22.4,29,0.2,100,89],[800,1126,21.9,32,0.3,86,92],[900,1060,21.3,36,0.4,77,94],[1000,983,20.4,48,0.6,65,95],[1100,875,18.9,89,1.3,54,93]]},"3":{"charge":3,"v0":150,"minDist":300,"maxDist":1600,"dispersion":39,"table":[[300,1411,29,16,0.1,375,126],[400,1380,28.9,16,0.1,287,129],[500,1348,28.7,16,0.1,254,130],[600,1316,28.6,16,0.1,194,133],[700,1282,28.4,17,0.2,167,136],[800,1247,28.1,18,0.1,154,137],[900,1210,27.8,19,0.2,129,141],[1000,1171,27.4,21,0.2,115,143],[1100,1129,27,23,0.3,104,145],[1200,1084,26.5,25,0.3,94,146],[1300,1034,25.8,28,0.4,85,147],[1400,976,25,33,0.5,76,147],[1500,907,23.9,43,0.7,70,145],[1600,813,22.3,0,0,60,140]]},"4":{"charge":4,"v0":180,"minDist":400,"maxDist":2200,"dispersion":53,"table":[[400,1411,35.3,12,0,439,201],[500,1388,35.2,12,0,408,201],[600,1365,35.1,11,0,304,204],[700,1341,35,13,0.1,288,204],[800,1317,34.8,13,0.1,230,207],[900,1292,34.7,13,0.1,220,208],[1000,1266,34.4,13,0.1,185,210],[1100,1239,34.2,14,0.1,177,211],[1200,1211,33.9,14,0.1,153,213],[1300,1182,33.6,15,0.2,140,215],[1400,1152,33.2,15,0.2,129,216],[1500,1120,32.8,17,0.2,119,216],[1600,1086,32.4,18,0.3,110,216],[1700,1050,31.8,19,0.3,102,216],[1800,1011,31.2,21,0.4,98,216],[1900,968,30.4,23,0.4,88,214],[2000,920,29.6,27,0.5,81,211],[2100,864,28.4,34,0.7,76,208],[2200,793,26.9,0,0,66,199]]}},"reforger_m252":{"0":{"charge":0,"v0":66,"minDist":50,"maxDist":400,"dispersion":10,"table":[[50,1540,13.3,61,0.1,91,3],[100,1479,13.2,62,0.1,41,4],[150,1417,13.1,67,0.2,24,4],[200,1350,12.9,70,0.3,18,4],[250,1280,12.6,78,0.3,15,5],[300,1202,12.3,94,0.5,12,5],[350,1108,11.8,145,1,10,5],[400,963,10.8,0,0,8,6]]},"1":{"charge":1,"v0":101,"minDist":100,"maxDist":900,"dispersion":23,"table":[[100,1547,20,28,0,117,11],[200,1493,19.9,28,0.1,66,12],[300,1437,19.8,28,0.1,43,13],[400,1379,19.5,31,0.1,32,14],[500,1317,19.3,32,0.2,25,15],[600,1250,18.8,35,0.2,20,16],[700,1176,18.3,43,0.4,17,17],[800,1087,17.6,57,0.6,14,18],[900,958,16.2,139,1.8,12,18]]},"2":{"charge":2,"v0":138,"minDist":200,"maxDist":1600,"dispersion":39,"table":[[200,1538,26.6,15,0,169,26],[300,1507,26.6,15,0.1,88,27],[400,1476,26.5,16,0.1,77,27],[500,1444,26.4,17,0.1,54,29],[600,1411,26.2,17,0.1,45,30],[700,1376,26,18,0.1,41,31],[800,1342,25.8,18,0.1,34,33],[900,1305,25.6,19,0.2,30,34],[1000,1267,25.3,20,0.2,28,35],[1100,1226,24.9,22,0.2,24,37],[1200,1182,24.5,24,0.2,23,38],[1300,1133,24,26,0.3,21,39],[1400,1077,23.3,30,0.4,19,40],[1500,1011,22.4,42,0.6,17,40],[1600,916,21,104,1.8,15,40]]},"3":{"charge":3,"v0":168,"minDist":300,"maxDist":2300,"dispersion":54,"table":[[300,1534,31.7,11,0,190,43],[400,1511,31.7,11,0,108,44],[500,1489,31.6,12,0,100,45],[600,1466,31.5,12,0,73,46],[700,1443,31.4,12,0,63,48],[800,1419,31.3,12,0,55,49],[900,1395,31.2,12,0.1,49,50],[1000,1370,31,12,0.1,48,51],[1100,1345,30.8,13,0.1,41,53],[1200,1319,30.6,14,0.1,39,54],[1300,1292,30.4,14,0.2,34,56],[1400,1263,30.1,14,0.1,33,57],[1500,1234,29.8,15,0.2,30,59],[1600,1203,29.5,16,0.2,28,61],[1700,1170,29.1,17,0.3,26,62],[1800,1134,28.6,19,0.3,25,62],[1900,1096,28.1,22,0.4,23,64],[2000,1052,27.4,25,0.4,21,64],[2100,1001,26.6,31,0.6,19,65],[2200,935,25.4,44,0.9,18,64],[2300,812,23,0,0,14,59]]},"4":{"charge":4,"v0":196,"minDist":400,"maxDist":2900,"dispersion":69,"table":[[400,1531,36.3,9,0,208,63],[500,1514,36.2,9,0,127,65],[600,1496,36.2,9,0.1,106,66],[700,1478,36.1,9,0,105,66],[800,1460,36,9,0,80,68],[900,1442,35.9,9,0,71,69],[1000,1424,35.8,10,0,71,69],[1100,1405,35.7,10,0.1,59,72],[1200,1386,35.6,9,0.1,58,72],[1300,1366,35.4,10,0.1,50,75],[1400,1347,35.3,10,0.1,47,77],[1500,1326,35.1,11,0.1,46,77],[1600,1305,34.9,11,0.1,41,80],[1700,1284,34.6,11,0.1,38,81],[1800,1262,34.4,11,0.1,36,83],[1900,1238,34.1,12,0.1,34,84],[2000,1214,33.8,12,0.1,31,87],[2100,1188,33.5,13,0.2,32,86],[2200,1163,33.1,14,0.2,29,88],[2300,1135,32.7,15,0.2,28,89],[2400,1105,32.2,17,0.2,26,90],[2500,1072,31.7,17,0.3,25,91],[2600,1036,31,20,0.3,23,91],[2700,995,30.3,25,0.5,22,91],[2800,946,29.2,31,0.6,20,91],[2900,875,27.9,64,1.5,18,88]]}},"reforger_m252_smoke":{"1":{"charge":1,"v0":91,"minDist":200,"maxDist":750,"dispersion":18,"table":[[200,1463,17.7,35,0.1,68,15],[250,1428,17.6,36,0.1,61,15],[300,1392,17.5,39,0.2,46,16],[350,1353,17.3,39,0.1,40,17],[400,1314,17.2,42,0.3,35,17],[450,1272,16.9,44,0.2,32,18],[500,1228,16.7,48,0.3,28,19],[550,1180,16.4,54,0.4,26,20],[600,1126,16,63,0.6,23,20],[650,1063,15.4,77,0.7,20,21],[700,986,14.7,150,1.7,18,21],[750,836,13,0,0,15,20]]},"2":{"charge":2,"v0":125,"minDist":200,"maxDist":1400,"dispersion":33,"table":[[200,1528,24.8,19,0.1,173,35],[300,1491,24.7,19,0.1,131,35],[400,1454,24.6,19,0.1,88,37],[500,1415,24.4,19,0.1,71,39],[600,1376,24.2,20,0.1,63,40],[700,1333,24,22,0.1,53,42],[800,1290,23.7,23,0.2,44,45],[900,1243,23.3,25,0.2,39,47],[1000,1192,22.9,28,0.3,35,48],[1100,1135,22.3,31,0.3,32,39],[1200,1069,21.6,39,0.5,29,51],[1300,984,20.5,58,0.9,25,51],[1400,827,18,0,0,20,48]]},"3":{"charge":3,"v0":156,"minDist":300,"maxDist":1900,"dispersion":46,"table":[[300,1522,29.6,14,0,190,58],[400,1495,29.6,14,0.1,142,59],[500,1468,29.5,14,0.1,115,60],[600,1441,29.3,14,0,96,62],[700,1413,29.2,14,0.1,83,64],[800,1384,29,14,0.1,77,65],[900,1354,28.9,16,0.2,65,68],[1000,1323,28.6,16,0.1,61,69],[1100,1291,28.4,17,0.2,53,72],[1200,1258,28.1,18,0.2,47,74],[1300,1222,27.7,18,0.2,43,76],[1400,1184,27.3,20,0.2,42,76],[1500,1143,26.8,23,0.3,38,79],[1600,1098,26.2,25,0.3,35,80],[1700,1047,25.5,30,0.5,32,81],[1800,983,24.5,38,0.6,29,80],[1900,899,23,84,1.5,26,79]]},"4":{"charge":4,"v0":185,"minDist":400,"maxDist":2400,"dispersion":57,"table":[[400,1517,33.6,11,0,201,82],[500,1496,33.5,10,0,162,83],[600,1474,33.5,11,0.1,135,85],[700,1452,33.4,11,0.1,116,86],[800,1430,33.2,11,0,112,86],[900,1407,33.1,12,0,91,90],[1000,1384,33,11,0.1,87,90],[1100,1360,32.8,12,0.1,74,94],[1200,1336,32.6,12,0.1,68,96],[1300,1311,32.4,13,0.1,63,98],[1400,1285,32.1,14,0.1,58,100],[1500,1258,31.9,14,0.2,54,101],[1600,1229,31.5,15,0.1,51,103],[1700,1200,31.2,17,0.2,48,105],[1800,1168,30.8,16,0.2,45,107],[1900,1134,30.3,18,0.2,43,107],[2000,1097,29.8,21,0.3,39,109],[2100,1057,29.1,23,0.3,36,110],[2200,1010,28.4,28,0.5,34,110],[2300,955,27.4,36,0.7,31,109],[2400,877,25.8,67,1.5,28,106]]}},"reforger_m252_illum":{"1":{"charge":1,"v0":97,"minDist":200,"maxDist":750,"dispersion":17,"table":[[200,1464,18.1,35,0.1,137,29],[250,1428,18,37,0.1,121,29],[300,1391,17.9,39,0.2,92,31],[350,1352,17.7,40,0.1,79,33],[400,1313,17.5,43,0.3,69,34],[450,1271,17.3,45,0.2,65,35],[500,1226,17,49,0.3,53,37],[550,1177,16.7,55,0.4,51,37],[600,1123,16.3,65,0.6,46,38],[650,1058,15.7,81,0.7,40,39],[700,980,15,151,1.7,36,39],[750,837,13.3,0,0,29,37]]},"2":{"charge":2,"v0":130,"minDist":200,"maxDist":1400,"dispersion":34,"table":[[200,1530,26.2,17,0.1,457,73],[300,1494,26.1,18,0.1,242,75],[400,1457,26,19,0.1,183,77],[500,1419,25.8,19,0.1,147,80],[600,1380,25.6,20,0.1,132,81],[700,1339,25.4,21,0.2,106,85],[800,1296,25.1,23,0.2,92,88],[900,1251,24.7,25,0.2,82,90],[1000,1201,24.3,27,0.3,73,93],[1100,1146,23.7,30,0.3,65,95],[1200,1083,23,35,0.4,60,96],[1300,1009,22,47,0.6,52,96],[1400,906,20.5,98,1.6,44,94]]},"3":{"charge":3,"v0":162,"minDist":300,"maxDist":1900,"dispersion":48,"table":[[300,1521,31.1,14,0,372,116],[400,1494,31.1,14,0.1,283,118],[500,1467,31,14,0.1,230,120],[600,1439,30.8,14,0,211,120],[700,1410,30.7,14,0.1,165,124],[800,1380,30.5,16,0.1,155,125],[900,1350,30.3,16,0.1,129,129],[1000,1318,30.1,16,0.2,122,130],[1100,1285,29.8,18,0.2,105,134],[1200,1250,29.4,19,0.2,95,136],[1300,1213,29.1,20,0.3,84,139],[1400,1173,28.6,21,0.2,80,139],[1500,1130,28.1,22,0.3,76,140],[1600,1083,27.4,26,0.3,70,141],[1700,1029,26.6,30,0.4,63,141],[1800,966,25.6,39,0.7,58,140],[1900,881,24.1,67,1.3,50,136]]},"4":{"charge":4,"v0":192,"minDist":400,"maxDist":2400,"dispersion":69,"table":[[400,1515,35.7,11,0,390,164],[500,1493,35.7,11,0.1,356,164],[600,1471,35.6,11,0.1,267,167],[700,1449,45.5,11,0.1,231,169],[800,1426,35.4,12,0.1,223,169],[900,1403,35.2,12,0.1,181,173],[1000,1379,35,12,0.1,174,173],[1100,1354,34.8,13,0.1,148,177],[1200,1329,34.6,13,0.1,143,178],[1300,1302,34.4,14,0.2,124,181],[1400,1275,34.1,14,0.1,121,181],[1500,1247,33.8,15,0.2,107,184],[1600,1216,33.4,15,0.1,95,186],[1700,1185,33,17,0.2,96,186],[1800,1152,32.6,18,0.3,86,188],[1900,1116,32.1,19,0.3,80,188],[2000,1078,31.5,21,0.4,78,188],[2100,1036,30.8,23,0.4,70,188],[2200,988,29.9,27,0.5,65,186],[2300,932,28.8,33,0.6,60,183],[2400,860,27.4,52,1.1,55,179]]}}};

const CANONICAL_REFORGER_ID_MAP: Record<string, keyof typeof ARMA_REFORGER_MORTAR_TABLES> = {
  reforger_2b14: 'reforger_2b14',
  '2b14': 'reforger_2b14',
  reforger_2b14_smoke: 'reforger_2b14_smoke',
  reforger_2b14_illum: 'reforger_2b14_illum',
  reforger_m252: 'reforger_m252',
  m252: 'reforger_m252',
  reforger_m252_smoke: 'reforger_m252_smoke',
  reforger_m252_illum: 'reforger_m252_illum',
};

export function solveMortarElevation(
  distance: number,
  deltaH: number,
  v0: number,
  gravity: number = G_STANDARD,
  lowArc: boolean = false
): { elevationDeg: number; timeOfFlight: number } | null {
  if (distance <= 0 || v0 <= 0 || gravity <= 0) return null;

  // Trajectory: y(x) = x * tan(theta) - (g * x^2) / (2 * v0^2 * cos^2(theta))
  // With 1/cos^2(theta) = 1 + tan^2(theta), quadratic in T = tan(theta):
  // A * T^2 - R * T + (deltaH + A) = 0
  const A = (gravity * distance * distance) / (2 * v0 * v0);
  const B = -distance;
  const C = deltaH + A;

  const discriminant = B * B - 4 * A * C;
  if (discriminant < 0) {
    return null; // Out of range
  }

  const sqrtDisc = Math.sqrt(discriminant);
  const T = lowArc ? (-B - sqrtDisc) / (2 * A) : (-B + sqrtDisc) / (2 * A);
  if (T <= 0 && lowArc) {
    // Target is below muzzle horizon or requires high arc
    return null;
  }

  const thetaRad = Math.atan(T);
  const thetaDeg = thetaRad * (180 / Math.PI);
  const cosTheta = Math.cos(thetaRad);
  if (cosTheta <= 0.0001) return null;

  const timeOfFlight = distance / (v0 * cosTheta);
  return {
    elevationDeg: thetaDeg,
    timeOfFlight,
  };
}

export function degToMil(deg: number, milType: 'NATO' | 'WARSAW' | 'MRAD'): number {
  if (milType === 'WARSAW') {
    return Math.round(deg * (6000 / 360) * 10) / 10;
  }
  if (milType === 'NATO') {
    return Math.round(deg * (6400 / 360) * 10) / 10;
  }
  return Math.round(deg * (Math.PI / 180) * 1000 * 10) / 10;
}

export function normalizeMortarProfile(m: MortarProfile): MortarProfile {
  const idLower = (m.id || '').toLowerCase();
  const nameLower = (m.name || '').toLowerCase();
  const rawMil = m.milType as string;
  let milType: 'NATO' | 'WARSAW' | 'MRAD' =
    rawMil === 'USSR_6000' ? 'WARSAW' : rawMil === 'NATO_6400' ? 'NATO' : m.milType || 'NATO';

  const isSquad =
    m.gameId === 'squad' ||
    idLower.startsWith('squad_') ||
    nameLower.includes('squad') ||
    nameLower.includes('hell cannon') ||
    nameLower.includes('ub-32');

  const physicsModel =
    m.physicsModel ||
    (idLower === 'squad_ub32' || idLower === 'squad_bm21'
      ? 'squad_rocket'
      : isSquad
      ? 'squad_mortar'
      : 'standard');

  let charges = m.charges;
  let minElevationMil = m.minElevationMil;
  let maxElevationMil = m.maxElevationMil;

  const canonicalKey = !isSquad ? CANONICAL_REFORGER_ID_MAP[idLower] : undefined;
  if (canonicalKey && ARMA_REFORGER_MORTAR_TABLES[canonicalKey]) {
    charges = ARMA_REFORGER_MORTAR_TABLES[canonicalKey];
    const is2B14 = canonicalKey.includes('2b14');
    milType = is2B14 ? 'WARSAW' : 'NATO';
    minElevationMil = is2B14 ? 750 : 800;
    maxElevationMil = is2B14 ? 1500 : 1550;
  }

  return {
    ...m,
    milType: isSquad ? 'NATO' : milType, // Squad sights always use 6400-mil scale (800-1579 mil)
    gameId: m.gameId || (isSquad ? 'squad' : 'arma_reforger'),
    physicsModel,
    minElevationMil,
    maxElevationMil,
    charges,
  };
}

/**
 * Computes interpolated firing solution from arma-mortar.com in-game ballistic tables.
 * Matches arma-mortar.com formulas for `mils` (range + longitudinal wind),
 * `zmils` (elevation delta per 100m altitude diff with < -100m 0.6x damping),
 * and `wind` (wLong & wCross).
 */
function solveTabularReforgerMortar(
  mortar: MortarProfile,
  activeCharge: number,
  autoCharge: boolean,
  chargeData: MortarCharge,
  distance: number,
  azimuth: number,
  deltaH: number,
  crosswind: number,
  headwind: number,
  cant: number,
  lang: Language
): MortarCalculationResult {
  const table = chargeData.table!;
  const minDist = table[0][0];
  const maxDist = table[table.length - 1][0];
  const isWarsaw = mortar.milType === 'WARSAW';
  const milFactor = isWarsaw ? 6000 / 360 : 6400 / 360;
  const fullCircleMil = isWarsaw ? 6000 : 6400;
  const milUnit = isWarsaw ? 'тыс.' : 'mil';

  const normalizedAzDeg = ((azimuth % 360) + 360) % 360;
  const baseBearingMil = Math.round(normalizedAzDeg * milFactor);

  if (distance < minDist || distance > maxDist || distance <= 0) {
    const msg =
      lang === 'ru'
        ? `Цель (${Math.round(distance)} м) вне дальности кольца ${activeCharge} (${minDist}–${maxDist} м)`
        : `Target (${Math.round(distance)}m) out of range for ring ${activeCharge} (${minDist}–${maxDist}m)`;
    return {
      charge: activeCharge,
      autoCharge,
      distance,
      elevation_deg: 0,
      elevation_mil: 0,
      base_elevation_mil: 0,
      height_correction_mil: 0,
      mil_type: mortar.milType,
      time_of_flight: 0,
      dispersion_radius: chargeData.dispersion,
      bearing_deg: normalizedAzDeg,
      bearing_mil: baseBearingMil,
      cant_correction_mil: 0,
      wind_drift_mil: 0,
      wind_long_m: 0,
      final_bearing_deg: Math.round(normalizedAzDeg * 10) / 10,
      final_bearing_mil: baseBearingMil,
      isInRange: false,
      physicsModel: 'standard',
      message: msg,
      summary_text: msg,
    };
  }

  // Pick last table row whose range <= distance
  let rowIdx = 0;
  for (let i = 0; i < table.length; i++) {
    if (distance >= table[i][0]) {
      rowIdx = i;
    }
  }

  const r0 = table[rowIdx];
  const hasNext = rowIdx + 1 < table.length;
  const r1 = hasNext ? table[rowIdx + 1] : table[rowIdx];
  const prev = rowIdx > 0 ? table[rowIdx - 1] : r0;

  // Longitudinal & crosswind effects from arma-mortar.com (`wLong/10 * hw`, `wCross/10 * cw`)
  const windLongM = Math.round((r0[6] / 10) * headwind);
  const windCrossMil = Math.round((r0[5] / 10) * crosswind);
  const effectiveDist = distance + windLongM;

  // Elevation interpolation (`engine.mils` equivalent) using active segment (or previous segment at upper bound)
  let baseElevMil = r0[1];
  if (hasNext && r1[0] > r0[0]) {
    const span = r1[0] - r0[0];
    const dMils = r0[1] - r1[1];
    const milsPer1m = dMils / span;
    baseElevMil = Math.round(r0[1] - (effectiveDist - r0[0]) * milsPer1m);
  } else if (!hasNext && r0[0] > prev[0]) {
    const span = r0[0] - prev[0];
    const dMils = prev[1] - r0[1];
    const milsPer1m = dMils / span;
    baseElevMil = Math.round(r0[1] - (effectiveDist - r0[0]) * milsPer1m);
  }

  // Height difference correction (`engine.zmils` equivalent)
  let zmilsPer100m = r0[3];
  if (hasNext && r1[0] > r0[0]) {
    const span = r1[0] - r0[0];
    const ratePer10m = (r1[3] - r0[3]) / (span / 10);
    const steps10m = (distance - r0[0]) / 10;
    zmilsPer100m = r0[3] + Math.round(steps10m * ratePer10m);
  }
  let zMils = Math.round((deltaH / 100) * zmilsPer100m);
  if (deltaH < -100) {
    zMils = Math.round(zMils * 0.6);
  }

  const heightCorrectionMil = -zMils;
  const finalElevMil = Math.max(0, baseElevMil + heightCorrectionMil);
  const elevationDeg = Math.round((finalElevMil / milFactor) * 10) / 10;

  // Interpolated Time of Flight
  let tof = r0[2];
  if (hasNext && r1[0] > r0[0]) {
    const t = (distance - r0[0]) / (r1[0] - r0[0]);
    tof = r0[2] + t * (r1[2] - r0[2]);
  }
  const timeOfFlight = Math.round(tof * 10) / 10;

  // Final Azimuth (degrees & mils)
  const rawBearingMil = Math.round(normalizedAzDeg * milFactor + windCrossMil);
  const finalBearingMil = ((rawBearingMil % fullCircleMil) + fullCircleMil) % fullCircleMil;
  const finalBearingDeg = Math.round((((normalizedAzDeg + windCrossMil / milFactor) % 360 + 360) % 360) * 10) / 10;

  const driftMilAbs = Math.abs(windCrossMil);
  const cantCorrectionMil = cant ? Math.round(cant * 1.5 * 10) / 10 : 0;

  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dhStr = `${deltaH >= 0 ? '+' : ''}${deltaH.toFixed(0)} м`;
  const hCorrStr = `${heightCorrectionMil >= 0 ? '+' : ''}${heightCorrectionMil} ${milUnit}`;
  const wCrossSign = windCrossMil > 0 ? `+${windCrossMil}` : `${windCrossMil}`;
  const wLongSign = windLongM > 0 ? `+${windLongM}` : `${windLongM}`;

  const summary_text =
    lang === 'ru'
      ? `███ [ МИНОМЁТ • ТАБЛИЦЫ REFORGER ] ███
[${now}] ${mortar.name}
Дистанция: ${distance.toFixed(0)} м | Кольцо: ${activeCharge} (${minDist}–${maxDist} м) | Δh: ${dhStr}
───────────────────────
ПРИЦЕЛ: ${finalElevMil} ${milUnit} (${elevationDeg.toFixed(1)}°) [база ${baseElevMil}, Δh ${hCorrStr}]
АЗИМУТ (УГЛОМЕР): ${finalBearingDeg.toFixed(1)}° / ${finalBearingMil} ${milUnit}${windCrossMil !== 0 || windLongM !== 0 ? ` (ветер: X=${wCrossSign} ${milUnit}, ΔД=${wLongSign} м)` : ''}
ВРЕМЯ ПОЛЁТА (ToF): ${timeOfFlight.toFixed(1)} сек
ДИСПЕРСИЯ (РАДИУС): ±${chargeData.dispersion} м
───────────────────────
КОМАНДА: «КОЛЬЦО ${activeCharge}, ПРИЦЕЛ ${finalElevMil}, АЗИМУТ ${finalBearingMil} ${milUnit} (${finalBearingDeg.toFixed(1)}°) — ОГОНЬ!»`
      : `███ [ MORTAR • REFORGER TABLES ] ███
[${now}] ${mortar.name}
Distance: ${distance.toFixed(0)}m | Ring: ${activeCharge} (${minDist}–${maxDist}m) | dH: ${deltaH >= 0 ? '+' : ''}${deltaH.toFixed(0)}m
───────────────────────
ELEVATION: ${finalElevMil} ${milUnit} (${elevationDeg.toFixed(1)}°) [base ${baseElevMil}, dH ${heightCorrectionMil >= 0 ? '+' : ''}${heightCorrectionMil}]
AZIMUTH: ${finalBearingDeg.toFixed(1)}° / ${finalBearingMil} ${milUnit}${windCrossMil !== 0 || windLongM !== 0 ? ` (wind: Az=${wCrossSign} ${milUnit}, dR=${wLongSign}m)` : ''}
TIME OF FLIGHT (ToF): ${timeOfFlight.toFixed(1)} sec
DISPERSION (RADIUS): ±${chargeData.dispersion}m
───────────────────────
COMMAND: "RING ${activeCharge}, ELEV ${finalElevMil}, AZIMUTH ${finalBearingMil} ${milUnit} (${finalBearingDeg.toFixed(1)}°) — FIRE!"`;

  return {
    charge: activeCharge,
    autoCharge,
    distance,
    elevation_deg: elevationDeg,
    elevation_mil: finalElevMil,
    base_elevation_mil: baseElevMil,
    height_correction_mil: heightCorrectionMil,
    mil_type: mortar.milType,
    time_of_flight: timeOfFlight,
    dispersion_radius: chargeData.dispersion,
    bearing_deg: normalizedAzDeg,
    bearing_mil: baseBearingMil,
    cant_correction_mil: cantCorrectionMil,
    wind_drift_mil: driftMilAbs,
    wind_long_m: windLongM,
    final_bearing_deg: finalBearingDeg,
    final_bearing_mil: finalBearingMil,
    isInRange: true,
    physicsModel: 'standard',
    summary_text,
  };
}

export function computeMortarBallistics(
  target: {
    distance: number;
    azimuth: number;
    delta_h: number;
    cant: number;
  },
  rawMortar: MortarProfile,
  selectedCharge: number | 'auto',
  crosswind: number = 0,
  lang: Language = 'ru',
  headwind: number = 0
): MortarCalculationResult {
  const mortar = normalizeMortarProfile(rawMortar);
  const distance = target.distance;
  const deltaH = target.delta_h;
  const azimuth = target.azimuth;

  const chargeKeys = Object.keys(mortar.charges || { 0: { charge: 0, v0: 110, minDist: 50, maxDist: 1235, dispersion: 15 } })
    .map(Number)
    .sort((a, b) => a - b);

  let activeCharge = chargeKeys[0] ?? 0;
  let autoCharge = false;

  if (selectedCharge === 'auto') {
    autoCharge = true;
    let found = false;
    for (const c of chargeKeys) {
      const ch = mortar.charges[c];
      if (ch && distance >= ch.minDist && distance <= ch.maxDist) {
        activeCharge = c;
        found = true;
        break;
      }
    }
    if (!found) {
      const firstCh = mortar.charges[chargeKeys[0] ?? 0];
      if (firstCh && distance < firstCh.minDist) {
        activeCharge = chargeKeys[0] ?? 0;
      } else {
        activeCharge = chargeKeys[chargeKeys.length - 1] ?? 0;
      }
    }
  } else {
    const requested = Number(selectedCharge);
    activeCharge = mortar.charges[requested] ? requested : chargeKeys[0] ?? 0;
  }

  const chargeData = mortar.charges[activeCharge] || {
    charge: 0,
    v0: 110,
    minDist: 50,
    maxDist: 1235,
    dispersion: 15,
  };

  // =========================================================================
  // 1. SQUAD UE4 BALLISTICS (Parabolic under g=9.81, ZERO wind drift, 6400 mil)
  // =========================================================================
  if (mortar.gameId === 'squad' || mortar.physicsModel === 'squad_mortar' || mortar.physicsModel === 'squad_rocket') {
    const isRocket = mortar.physicsModel === 'squad_rocket';
    const minDist = chargeData.minDist || (isRocket ? 250 : 50);

    if (distance < minDist) {
      const msg =
        lang === 'ru'
          ? `Дистанция ${distance} м меньше минимальной для ${mortar.name} (мин: ${minDist} м)`
          : `Distance ${distance}m below minimum range for ${mortar.name} (min: ${minDist}m)`;
      return {
        charge: activeCharge,
        autoCharge: false,
        distance,
        elevation_deg: 0,
        elevation_mil: 0,
        mil_type: 'NATO',
        time_of_flight: 0,
        dispersion_radius: chargeData.dispersion || 15,
        bearing_deg: azimuth,
        cant_correction_mil: 0,
        wind_drift_mil: 0,
        final_bearing_deg: Math.round(azimuth * 10) / 10,
        isInRange: false,
        physicsModel: mortar.physicsModel,
        message: msg,
        summary_text: msg,
      };
    }

    const sol = solveMortarElevation(distance, deltaH, chargeData.v0, G_SQUAD, isRocket);
    if (!sol) {
      const msg =
        lang === 'ru'
          ? `Цель (${distance} м, Δh=${deltaH >= 0 ? '+' : ''}${deltaH}м) вне зоны досягаемости ${mortar.name} (макс на ровной: ~${chargeData.maxDist} м)`
          : `Target (${distance}m, dH=${deltaH >= 0 ? '+' : ''}${deltaH}m) out of range for ${mortar.name} (flat max: ~${chargeData.maxDist}m)`;
      return {
        charge: activeCharge,
        autoCharge: false,
        distance,
        elevation_deg: 0,
        elevation_mil: 0,
        mil_type: 'NATO',
        time_of_flight: 0,
        dispersion_radius: chargeData.dispersion || 15,
        bearing_deg: azimuth,
        cant_correction_mil: 0,
        wind_drift_mil: 0,
        final_bearing_deg: Math.round(azimuth * 10) / 10,
        isInRange: false,
        physicsModel: mortar.physicsModel,
        message: msg,
        summary_text: msg,
      };
    }

    const elevMilExact = sol.elevationDeg * (6400 / 360);
    const elevMil = Math.round(elevMilExact);
    const elevationDeg = Math.round(sol.elevationDeg * 10) / 10;
    const tof = Math.round(sol.timeOfFlight * 10) / 10;

    // Check physical Squad barrel / sight elevation limits
    const minMil = mortar.minElevationMil ?? (isRocket ? 50 : 800);
    const maxMil = mortar.maxElevationMil ?? (isRocket ? 1100 : 1580);
    if (elevMil < minMil || elevMil > maxMil) {
      const msg =
        lang === 'ru'
          ? `Угол возвышения ${elevMil} mil вне допустимых углов наводки в Squad (${minMil}–${maxMil} mil)`
          : `Elevation ${elevMil} mil outside Squad sight limits (${minMil}–${maxMil} mil)`;
      return {
        charge: activeCharge,
        autoCharge: false,
        distance,
        elevation_deg: elevationDeg,
        elevation_mil: elevMil,
        mil_type: 'NATO',
        time_of_flight: tof,
        dispersion_radius: chargeData.dispersion || 15,
        bearing_deg: azimuth,
        cant_correction_mil: 0,
        wind_drift_mil: 0,
        final_bearing_deg: Math.round(azimuth * 10) / 10,
        isInRange: false,
        physicsModel: mortar.physicsModel,
        message: msg,
        summary_text: msg,
      };
    }

    const finalBearing = Math.round(((azimuth % 360) + 360) % 360 * 10) / 10;
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const dhStr = `${deltaH >= 0 ? '+' : ''}${deltaH.toFixed(0)} м`;

    const summary_text =
      lang === 'ru'
        ? `███ [ SQUAD • АРТРАСЧЁТ UE4 ] ███
[${now}] ${mortar.name}
Дистанция: ${distance.toFixed(0)} м | Перепад Δh: ${dhStr}
───────────────────────
ПРИЦЕЛ (SQUAD 6400): ${elevMil} mil (${elevationDeg}°)
АЗИМУТ (УГЛОМЕР): ${finalBearing.toFixed(1)}° (ветер в Squad = 0)
ВРЕМЯ ПОЛЁТА (ToF): ${tof.toFixed(1)} сек
КРУГ СНОСА / СПЛЭШ: ~${chargeData.dispersion} м
───────────────────────
КОМАНДА: «ПРИЦЕЛ ${elevMil}, АЗИМУТ ${finalBearing.toFixed(1)} — ОГОНЬ!»`
        : `███ [ SQUAD • BALLISTIC FIRE ORDER ] ███
[${now}] ${mortar.name}
Distance: ${distance.toFixed(0)}m | Alt Delta dH: ${deltaH >= 0 ? '+' : ''}${deltaH.toFixed(0)}m
───────────────────────
ELEVATION (SQUAD 6400): ${elevMil} mil (${elevationDeg}°)
AZIMUTH: ${finalBearing.toFixed(1)}° (Zero wind in Squad)
TIME OF FLIGHT (ToF): ${tof.toFixed(1)} sec
DISPERSION / SPLASH: ~${chargeData.dispersion}m
───────────────────────
COMMAND: "ELEVATION ${elevMil}, BEARING ${finalBearing.toFixed(1)} — FIRE!"`;

    return {
      charge: activeCharge,
      autoCharge: false,
      distance,
      elevation_deg: elevationDeg,
      elevation_mil: elevMil,
      mil_type: 'NATO',
      time_of_flight: tof,
      dispersion_radius: chargeData.dispersion || 15,
      bearing_deg: azimuth,
      cant_correction_mil: 0,
      wind_drift_mil: 0,
      final_bearing_deg: finalBearing,
      isInRange: true,
      physicsModel: mortar.physicsModel,
      summary_text,
    };
  }

  // =========================================================================
  // 2. ARMA REFORGER AUTHENTIC TABULAR MORTAR BALLISTICS (arma-mortar.com)
  // =========================================================================
  if (chargeData.table && chargeData.table.length > 0) {
    return solveTabularReforgerMortar(
      mortar,
      activeCharge,
      autoCharge,
      chargeData,
      distance,
      azimuth,
      deltaH,
      crosswind,
      headwind,
      target.cant,
      lang
    );
  }

  // =========================================================================
  // 3. FALLBACK PARABOLIC MORTAR PHYSICS (Custom / Mod Mortars without tables)
  // =========================================================================
  const sol = solveMortarElevation(distance, deltaH, chargeData.v0, G_STANDARD, false);

  if (!sol) {
    const errorMsg =
      lang === 'ru'
        ? `Цель (${distance} м) вне зоны досягаемости заряда ${activeCharge} (макс: ${chargeData.maxDist} м)`
        : `Target (${distance}m) out of range for charge ${activeCharge} (max: ${chargeData.maxDist}m)`;

    return {
      charge: activeCharge,
      autoCharge,
      distance,
      elevation_deg: 0,
      elevation_mil: 0,
      mil_type: mortar.milType,
      time_of_flight: 0,
      dispersion_radius: chargeData.dispersion,
      bearing_deg: azimuth,
      cant_correction_mil: 0,
      wind_drift_mil: 0,
      final_bearing_deg: azimuth,
      isInRange: false,
      physicsModel: 'standard',
      message: errorMsg,
      summary_text: errorMsg,
    };
  }

  const elevation_mil = degToMil(sol.elevationDeg, mortar.milType);

  // Wind drift correction fallback
  const driftMeters = 0.45 * crosswind * sol.timeOfFlight;
  const driftRad = distance > 0 ? driftMeters / distance : 0;
  const driftDeg = driftRad * (180 / Math.PI);
  const finalBearing = ((azimuth + driftDeg) % 360 + 360) % 360;

  const driftMil = degToMil(Math.abs(driftDeg), mortar.milType);
  const cantCorrectionMil = Math.round(target.cant * 1.5 * 10) / 10;

  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const milUnit = mortar.milType === 'WARSAW' ? 'тыс.' : 'mil';

  const summary_text =
    lang === 'ru'
      ? `███ [ МИНОМЕТНЫЙ РАСЧЕТ • REFORGER ] ███
[${now}] ${mortar.name}
Дистанция: ${distance.toFixed(0)} м | Заряд: ${activeCharge} (v0=${chargeData.v0} м/с) | Δh: ${deltaH >= 0 ? '+' : ''}${deltaH.toFixed(0)} м
───────────────────────
ПРИЦЕЛ (ВОЗВЫШЕНИЕ): ${elevation_mil.toFixed(0)} ${milUnit} (${sol.elevationDeg.toFixed(1)}°)
УГЛОМЕР (АЗИМУТ): ${finalBearing.toFixed(1)}° ${driftDeg !== 0 ? `(поправка ветра: ${driftMil.toFixed(0)} ${milUnit})` : ''}
ВРЕМЯ ПОЛЕТА: ${sol.timeOfFlight.toFixed(1)} сек
РАССЕИВАНИЕ (ДИСПЕРСИЯ): ±${chargeData.dispersion} м
───────────────────────
КОМАНДА: «ЗАРЯД ${activeCharge}, ПРИЦЕЛ ${elevation_mil.toFixed(0)}, УГЛОМЕР ${finalBearing.toFixed(1)} — ОГОНЬ!»`
      : `███ [ MORTAR FIRE MISSION • REFORGER ] ███
[${now}] ${mortar.name}
Distance: ${distance.toFixed(0)}m | Charge: ${activeCharge} (v0=${chargeData.v0}m/s) | dH: ${deltaH >= 0 ? '+' : ''}${deltaH.toFixed(0)}m
───────────────────────
ELEVATION: ${elevation_mil.toFixed(0)} ${milUnit} (${sol.elevationDeg.toFixed(1)}°)
AZIMUTH: ${finalBearing.toFixed(1)}° ${driftDeg !== 0 ? `(wind corr: ${driftMil.toFixed(0)} ${milUnit})` : ''}
TIME OF FLIGHT: ${sol.timeOfFlight.toFixed(1)} sec
DISPERSION (RADIUS): ±${chargeData.dispersion}m
───────────────────────
COMMAND: "CHARGE ${activeCharge}, ELEVATION ${elevation_mil.toFixed(0)}, DEFLECTION ${finalBearing.toFixed(1)} — FIRE!"`;

  return {
    charge: activeCharge,
    autoCharge,
    distance,
    elevation_deg: Math.round(sol.elevationDeg * 10) / 10,
    elevation_mil,
    mil_type: mortar.milType,
    time_of_flight: Math.round(sol.timeOfFlight * 10) / 10,
    dispersion_radius: chargeData.dispersion,
    bearing_deg: azimuth,
    cant_correction_mil: cantCorrectionMil,
    wind_drift_mil: driftMil,
    final_bearing_deg: Math.round(finalBearing * 10) / 10,
    isInRange: true,
    physicsModel: 'standard',
    summary_text,
  };
}

export interface TotScheduleEntry {
  id: string;
  timeOfFlight: number;
  maxTofSec: number;
  fireDelaySec: number;
  isFirstToFire: boolean;
}

/**
 * Computes simultaneous impact (Time-On-Target) firing delays across active firing units.
 * The unit with the longest time-of-flight fires first (+0.0s), while faster trajectories wait
 * maxTof - unitTof so every shell/round arrives together.
 */
export function computeTotSchedule(
  items: { id: string; timeOfFlight: number; valid: boolean }[]
): Record<string, TotScheduleEntry> {
  const validItems = items.filter((i) => i.valid && i.timeOfFlight > 0);
  if (validItems.length === 0) return {};

  const maxTofSec = Math.round(Math.max(...validItems.map((i) => i.timeOfFlight)) * 10) / 10;
  const result: Record<string, TotScheduleEntry> = {};

  for (const item of validItems) {
    const rawDelay = Math.max(0, maxTofSec - item.timeOfFlight);
    const fireDelaySec = Math.round(rawDelay * 10) / 10;
    result[item.id] = {
      id: item.id,
      timeOfFlight: item.timeOfFlight,
      maxTofSec,
      fireDelaySec,
      isFirstToFire: fireDelaySec < 0.05,
    };
  }

  return result;
}
