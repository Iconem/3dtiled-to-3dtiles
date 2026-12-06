import json, re, datetime
c = json.load(open('data/cand.json', encoding='utf8'))
OWN_ALL = '''AgolPower TDIM_3D cityoflaunceston Maxwell.Taylor moretonbaygis Fenggong.Xu@moretonbay.qld.gov.au_moretonbay Simon.Hill@moretonbay.qld.gov.au_moretonbay steve.taylor1 syates@unley.sa.gov.au_unley
doris.at phillip111 Urban_Brooks engefoto.sa sanderllan_tpfe CityofKelowna_GIS CityofFredericton DOS_GIS NorthBay georepentigny open.data_cityofnanaimo jjia@whiterockcity.ca_whiterock Aeroquest kpitre_annapoliscounty adawson
chgr_esrich christian.hoehener@stadt.sg.ch gmiele_zurich radek@konference miluse.dolanska_muck Alta4_Cux Andreas.Nickol DSchlagkamp Photo_AVT_3D SchroederALG Stadt_Straubing Stawal Ulrike.Pross@bruchsal.de psa_esridech thokam mam4org portaladminagol JKrischler_SP_Digital
bydata_pro_plus PZA_RambollGlobal PZA_ramboll_eu PEGE_NIRAS AdminSBT AdminSegovia delsazgf@madrid.es_Madrid_eu lopezbc@madrid.es_Madrid_eu isaac.sanchez@esri.es_eeap javier.pablos.ingenierias jose.jimenez_geogeeks
AdminSigMRN BeMap_info amerour capl_flaganne cd21admin cgoupil@maregionsud jquerci@maregionsud grand_nancy nimes_metropole sigcotentin tboch_esrifrance fcousin
Agnes.Kowalczyk James.Gillespie@os.uk_osonline harrow glawrence_heng jcurran_heng ritchingsj_CBMDC jassibey dmitev@worldbankgroup.org_gedd matthew.santos_GovGuamGIS esrichinahk
DeirHanaMuni HHasharon PinkasGIST duanias_e oraqiva_muni ortalgeomap rami5569 trig-yavne triggis chevib_modil abertone abertone_esriitalia2 esriitalia_unina
kiri_gis kiri_ise arakawakaryu2 tamr3060 kazuki_yoshida Gediminas_Vaiciunas dominykas_droneteam liz12952@esri.com_apac geopoort hgl02238 content_gmdb welmers_esrinederland
5038.alro Jan.Kristian.Hellan@geodata.no_Geodata ow_cisbre stefanie.adamou@pbe.oslo.kommune.no_oslo admin_bk Magnus.Haugstad@nordrefollo.kommune.no_nordrefollo pnadmin dromeroOGIT mcalamlam_RS k.wojenka_MPULODZ maciej.sznabel_UMO pacanab1
telma.fernandes.esript zilina_admin peter.michal stockholm_creator sokigo_pebo A7Urban Pingtung_County_Government
MillerAma Natalie.Campos@itd.sbcounty.gov_sbcounty RichardsonGIS TOCGIS TorranceCA_GIS Urban_Don aherrera@newhavenct.gov alex.rodd_Pictometry bbq_sfgov comadmin_comgis gsb8494x johnu@cityofpalmdesert.org_CPD
krishnm_nngov mneedle usace_kds WylieTx_GIS JBerg_STAUG MapService_Admin GregJameson n5875_pj steve.mulberry@nv5.com charles.staton.nearmap CORMGIS1 bobb12 robstauder_hlplanning will.evans@clerc.co FEMA_MAC'''.split()
IDS = {106, 141, 133, 130, 127, 2072, 2210, 861, 1957, 1617, 1832, 1286, 21, 1, 1099, 1095, 1383, 1683, 1186, 1228, 1218, 1205, 1204, 909, 1039, 1135, 1358, 1970, 1655, 1409, 1677, 1363, 850, 1988, 949, 1110,
       516, 1658, 1709, 1165, 905, 1366, 1308, 1212, 1202, 1671, 1160, 1833, 1450, 1340, 92, 23, 1360, 751, 667, 1354, 995, 897, 1499, 916, 1703, 1026, 126, 832, 619, 1479, 1888, 1886, 1887,
       241, 282, 498, 500, 601, 356, 869, 831, 739, 662, 244, 278, 245, 337, 283, 476, 532, 318, 594, 596, 2167, 2181, 2183, 2195, 1862, 2178, 2160, 2186, 422, 243, 421, 1501, 1944, 1371, 1341, 1382,
       1091, 1353, 1361, 1229, 1185, 1004, 1103, 1032, 1234, 1188, 2120, 1785, 1827, 1712, 1738, 1601, 1828, 950, 1111, 1171, 1167, 2080, 2086, 1974, 2131, 2093, 2034}
DROP_TITLE = re.compile(r'Flash |Dixie|Busby|BusbySt|Tribal|Elementary|Campus|Stadium|Hotel', re.I)
keep = []
for r in c:
    if r['known'] or r['bad'] or r['owner'] in ('scenelayerpublisher', 'zrhdata_publish'): continue
    if r['owner'] in OWN_ALL or r['i'] in IDS:
        if DROP_TITLE.search(r['title'] or '') and r['i'] not in IDS: continue
        keep.append(r)
# dedupe: same owner, same city, area within 3%
keep.sort(key=lambda r: (not r.get('nodePages'), r.get('wkid') not in (4326, 4978, 3857), -(r['area'] or 0)))
out = []
for r in keep:
    if any(o['owner'] == r['owner'] and o['gcity'] == r['gcity'] and o['format'] == r['format'] and abs((o['area'] or 0) - (r['area'] or 0)) <= 0.03 * max(o['area'] or 1, 1) for o in out):
        continue
    out.append(r)
json.dump(out, open('data/selected.json', 'w', encoding='utf8'), ensure_ascii=False)
import collections
print(len(keep), len(out)); print(collections.Counter(r['cc'] for r in out).most_common())
