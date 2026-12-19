// Dil tespiti için küçük sözlükler. Amaç: özel harfi (ç ğ ı ş ö ü) olmayan sözcükleri
// ("kalem", "masa", "pencil", "table") tanıyabilmek. Her iki dilde de geçen sözcükler
// (on, son, at, her, boy, set, top, film, plan, problem…) bilerek listelere alınmadı.
// Hepsi küçük harf; Türkçe harfler korunur.

const TR = `
bir ve ile için gibi bu şu o ben sen biz siz onlar bana sana ona bize size onlara beni seni onu bizi sizi
onları benim senin onun bizim sizin onların kendi kendini kendine kendisi kendisini kendinden kendileri
birini birine birinin birinden biriyle birisi birisini birisine birisinin birisiyle şey şeyi şeye şeyden
şeyin şeyle şeyler şeyleri kimse kimseye kimseyi hiçbir herhangi hepsi herkes herkese herkesi bazı bazen
birkaç çoğu tüm bütün hiç da de ki ne mi mı mu mü değil var yok daha en çok az fazla kadar sonra önce göre
karşı rağmen üzere birlikte beraber olarak diye ise ama fakat ancak veya ya yahut yada hem sadece yalnız
yani tabii evet hayır belki zaten yine tekrar hala hâlâ artık hemen şimdi bile dahi ayrıca başka diğer
öteki beri dolayı itibaren doğru karşın üstüne altına içinde dışında yanında önünde arkasında arasında
üzerinde altında hakkında boyunca sırasında yerine nasıl neden niçin niye nerede nereye nereden hangi
kaç kime kimi kimin çünkü eğer madem şayet hatta oysa halbuki sanki adeta gayet oldukça epey pek
tamamen tamamıyla kesinlikle mutlaka gerçekten aslında genelde genellikle sıkça nadiren asla daima
neredeyse yaklaşık iken diye dek değin üzre öyle böyle şöyle burada orada şurada buraya oraya buradan
oradan şu an şimdiki önceki sonraki ilk tek çift yarım bazısı hiçbiri biraz birçok pekçok

etmek olmak yapmak vermek almak gelmek gitmek bakmak kalmak durmak tutmak bulmak koymak getirmek götürmek
yemek içmek demek söylemek istemek sevmek bilmek okumak yazmak anlamak beklemek görmek duymak düşünmek
konuşmak çalışmak öğrenmek öğretmek başlamak bitirmek bırakmak kaçmak kaçınmak vazgeçmek ertelemek
reddetmek ilgilenmek atlatmak tüketmek rastlamak kurmak çözmek bozulmak yıkılmak geçinmek havalanmak
çıkarmak kısmak kaybetmek kazanmak harcamak ödemek satmak kiralamak taşımak taşınmak dönmek döndürmek
açmak kapatmak girmek çıkmak inmek binmek yürümek koşmak uçmak yüzmek oturmak kalkmak uyumak uyanmak
yatmak giymek yıkamak temizlemek pişirmek kesmek kırmak düşmek atmak itmek çekmek yakalamak saklamak
gizlemek aramak sormak cevaplamak yanıtlamak anlatmak açıklamak göstermek denemek seçmek hatırlamak
unutmak affetmek suçlamak övmek eleştirmek desteklemek korumak savunmak saldırmak yasaklamak engellemek
önlemek sağlamak gerektirmek içermek oluşmak oluşturmak artırmak azaltmak geliştirmek değiştirmek
değişmek büyümek küçülmek yaşamak ölmek doğmak evlenmek boşanmak ağlamak gülmek gülümsemek bağırmak
fısıldamak olan eden yapan veren alan olmayan olabilir edilmek yapılmak verilmek alınmak etme olma yapma
et ol yap ver al gel git bak kal dur tut bul koy getir yaz oku sor söyle anla bekle gör duy

terk iptal kabul red ret yardım devam kontrol tamir tavsiye teşekkür rica dua hayal itiraf inkar iddia
ikna tahmin tercih takip tedavi teslim tasarruf israf inşa icat keşif kavga tartışma şikayet teklif
talep taklit tarif tasvir tebrik tehdit ihmal ihtiyaç iflas ifade ilan imza isyan itaat itiraz izah izin
merak mücadele müdahale rekabet sabır sebep sohbet tasarım tecrübe deneyim tehlike teşvik yatırım zarar
fayda yarar kâr zevk keyif heves emek çaba gayret dikkat ilgi istek arzu niyet karar seçim fırsat şans

ev araba masa kalem kitap defter elma armut muz üzüm portakal limon çilek kiraz karpuz kavun deniz göl
nehir dağ orman ağaç çiçek yaprak taş toprak kum su hava ateş güneş ay yıldız bulut yağmur kar rüzgar
rüzgâr fırtına gök gökyüzü dünya ülke şehir kent köy kasaba mahalle sokak cadde yol köprü bina oda kapı
pencere duvar tavan zemin merdiven mutfak banyo bahçe yatak sandalye koltuk dolap halı perde lamba ayna
saat telefon bilgisayar ekran klavye televizyon radyo kamera fotoğraf resim tablo müzik şarkı ses
gürültü sessizlik oyun oyuncak para fiyat ücret maaş borç kredi banka hesap fatura vergi pazar çarşı
mağaza dükkan dükkân market alışveriş hediye paket kutu çanta cüzdan anahtar kilit gözlük şapka elbise
gömlek pantolon etek ceket mont palto ayakkabı çorap eldiven yüzük kolye küpe ekmek peynir zeytin
yumurta süt yoğurt tavuk balık pirinç çorba salata sebze meyve şeker tuz biber yağ bal reçel çay kahve
kahvaltı öğle akşam tatlı kek yemeği suyu

insan adam kadın erkek kız oğlan çocuk bebek genç yaşlı anne baba ana dede nine büyükanne büyükbaba teyze
hala amca dayı yenge enişte kardeş abla abi ağabey kuzen eş koca karı arkadaş dost düşman komşu misafir
yabancı öğrenci öğretmen hoca müdür patron işçi memur doktor hemşire avukat hakim hâkim asker şoför
garson aşçı satıcı müşteri yazar şair ressam sanatçı oyuncu şarkıcı mühendis mimar çiftçi balıkçı terzi
berber kasap fırıncı bakkal kişi kişiyi kişinin insanlar çocuklar

vücut beden baş kafa saç yüz göz kulak burun ağız dudak diş dil boyun omuz kol el parmak tırnak göğüs
karın sırt bel bacak diz ayak topuk kalp akciğer mide kan kemik deri kas beyin

hayat yaşam ölüm sağlık hastalık ağrı acı sıcaklık zaman dakika saniye gün gece sabah hafta yıl yüzyıl
mevsim ilkbahar yaz sonbahar kış bugün yarın dün geçmiş gelecek tarih bilgi bilim sanat kültür edebiyat
felsefe matematik fizik kimya biyoloji coğrafya ekonomi siyaset politika hukuk kanun yasa hak özgürlük
adalet barış savaş zafer başarı başarısızlık hata yanlış gerçek yalan sır sorun mesele konu durum olay
sonuç amaç hedef yöntem çözüm cevap soru fikir düşünce duygu his sevgi aşk nefret korku endişe kaygı umut
rüya öfke kıskançlık utanç gurur mutluluk üzüntü keder neşe huzur rahatlık zorluk kolaylık güç kuvvet
enerji iş görev sorumluluk meslek kariyer şirket firma kurum kuruluş devlet hükümet toplum halk millet
vatandaş ulus nüfus kalabalık grup takım ekip aile akraba evlilik düğün doğum tatil yolculuk seyahat gezi
bilet uçak tren otobüs gemi vapur bisiklet taksi araç trafik kaza yangın deprem sel kelime anlam anlamı
cümle ders okul sınıf sınav ödev kütüphane üniversite hastane eczane ilaç sinema tiyatro konser proje
otel spor kafe lokanta restoran menü dert keyif şaka oyun yarış maç kural düzen sıra adım yön taraf

iyi kötü güzel çirkin büyük küçük uzun kısa geniş dar yüksek alçak derin sığ ağır hafif hızlı yavaş kolay
zor yeni eski zengin fakir yoksul mutlu mutsuz üzgün kızgın sinirli sakin yorgun tembel çalışkan akıllı
zeki aptal cesur korkak nazik kibar kaba temiz kirli dolu boş açık kapalı sahte önemli gerekli mümkün
imkansız imkânsız özel genel basit karmaşık tehlikeli güvenli sağlam zayıf güçlü sert yumuşak ekşi tuzlu
lezzetli hazır meşhur ünlü nadir sık erken geç sıcak soğuk ılık serin kuru ıslak sessiz gürültülü
karanlık aydınlık parlak renkli beyaz siyah kara kırmızı mavi yeşil sarı mor pembe gri turuncu
kahverengi lacivert ucuz pahalı bedava ücretsiz sıradan olağan garip tuhaf ilginç sıkıcı eğlenceli
komik ciddi dürüst sadık kıskanç cömert cimri bencil kibirli mütevazı utangaç sabırlı sabırsız dikkatli
dikkatsiz meşgul hasta sağlıklı aç tok susuz uykulu şişman ince kalın uzak yakın ileri geri yukarı aşağı
iç dış ön arka yan orta üst alt sağ sol kuzey güney doğu batı merkez yer aynı farklı benzer eşit tam eksik
diğer başarılı başarısız yararlı faydalı zararlı kesin belirsiz açıkça hızla yavaşça dikkatle sessizce
kolayca aniden birden muhtemelen maalesef neyse özellikle yalnızca henüz çoktan yakında sonunda nihayet
derhal sürekli devamlı hemen bazen yavaş acele çabuk erkenden

bol ters düz eğri dik yassı sivri kör sağır dilsiz topal çıplak ıssız tenha bereketli verimli kıt
kedi köpek inek koyun keçi kuzu tavşan aslan kaplan fil ayı kurt tilki yılan kartal güvercin karga arı
sinek böcek örümcek kelebek kuş eşek deve fare yarasa sopa
`;

// Yalnızca İngilizcede olan sık sözcükler.
const EN = `
the a an of to in at for with by from up down out off over under about into onto upon through across
along around after before behind between among against without within during since until till toward
towards near away back and or but nor so yet if then than that this these those there here where when
why how what which who whom whose whatever whoever whenever wherever however its is are was were be been
being am do does did done doing have has had having will would shall should could may might must ought
no yes all any some every each either neither both few many much more most less least other another such
same own very too also just only even still already again ever never always often sometimes usually
rather quite almost enough really perhaps maybe i me my mine you your yours he him his she hers we
our ours they them their theirs myself yourself himself herself itself ourselves themselves oneself one
one's someone somebody something somewhere anyone anybody anything anywhere everyone everybody everything
everywhere nobody nothing nowhere sb sth smb smth sb's sth's someone's somebody's oneself's whether
while though although unless because instead besides beyond despite inside outside throughout

be say get make go know take see come think look want give use find tell ask work seem feel try leave call
keep let begin help talk turn start show hear play run move like live believe hold bring happen write
provide sit stand lose pay meet include continue learn change lead understand watch follow stop create
speak read allow add spend grow open walk win offer remember love consider appear buy wait serve die send
expect build stay fall cut reach kill remain suggest raise pass sell require report decide pull break
carry drive put throw catch wear choose eat drink sleep sing dance swim fly ride climb jump laugh cry
smile shout whisper agree argue complain apologize apologise forgive forget hate hope wish worry care
mind miss fail succeed avoid deny admit refuse accept reject prefer pretend promise threaten warn advise
encourage force persuade convince invite prevent protect save waste borrow lend owe earn steal hide seek
search check fix repair clean wash cook bake boil fry pour mix shake hang fill empty pack close shut lock
knock ring bite kick hit beat punch push press pick drop lift lay lie rise wake kneel bend stretch
give gave given got gotten made went gone knew known took taken saw seen came thought looked wanted told
asked worked felt tried left kept began begun brought written wrote stood lost paid met led understood
spoke spoken read grew grown won bought sent built fell fallen sold drove driven threw thrown caught
wore worn chose chosen ate eaten drank drunk slept sang sung swam flew flown rode climbed broke broken
figure sort point pull settle look count rely depend deal cope get along calm cheer clear sum
wipe wear tear tidy brush dress hurry slow speed

time year people way day man woman child children world life hand part place case week company system
question government number night home water room mother father brother sister friend area money story
fact month lot right study book eye job word business issue side kind head house service power hour game
line end member law car city community name president team minute idea kid body information parent face
others level office door health person war history party result morning reason research girl guy moment
air teacher education foot feet age policy process music market sense nation college interest death
experience effect class care field development role effort rate heart drug leader light voice wife
police mind price decision view relationship town road arm difference value building action season
society tax director position player record paper space ground form event official matter center centre
couple site activity table need court oil situation cost industry street image phone picture practice
piece land product doctor wall patient worker news movie north south east west love support technology
step baby computer type attention tree source organization hair window evidence population truth knowledge
weather rain snow wind sun moon star sky sea river lake mountain forest island beach field garden flower
grass leaf stone rock sand fire earth animal bird fish dog cat horse cow sheep pig chicken mouse rabbit
lion tiger bear wolf fox snake bee fly spider butterfly apple orange banana grape lemon cherry pear
bread cheese butter milk egg meat rice soup salad sugar salt pepper tea coffee juice breakfast lunch
dinner meal kitchen bedroom bathroom floor ceiling roof chair desk bed sofa shelf mirror lamp clock key
bag box bottle cup glass plate knife fork spoon pen pencil notebook letter card ticket map gift toy shoe
shirt dress skirt coat jacket hat glove ring watch wallet umbrella train plane ship boat bus bike bicycle
truck road bridge station airport hospital school library church shop store village country
journey trip holiday vacation weekend birthday wedding husband daughter uncle aunt cousin neighbour
neighbor stranger enemy guest boss nurse lawyer judge soldier driver farmer writer singer actor
engineer artist cook student customer friendship childhood freedom happiness sadness anger fear hope
dream thought feeling memory mistake success failure skill habit advice opinion attitude behaviour
behavior opportunity chance danger safety peace victory loss gain profit debt loan income salary rent
bill tax trade deal goal purpose method solution answer sentence meaning translation example
lesson exam homework grade subject science art language truth lie secret silence noise sound song

good new first last long great little old big high different small large next early young important
public bad able free sure clear true whole real best better hard strong possible special easy happy sad
angry tired hungry thirsty beautiful ugly pretty nice kind rude polite brave afraid scared lazy busy
rich poor cheap expensive dirty clean quiet loud dark bright heavy soft wide narrow deep shallow thick
thin hot cold warm cool wet dry sweet bitter sour full empty safe dangerous careful careless honest
lucky famous strange simple difficult serious funny boring interesting useful useless healthy ill sick
ready late quick slow fast fresh tiny huge certain likely available common popular similar regular
particular familiar single double necessary wrong fair proud shy calm nervous upset worried excited
surprised amazing wonderful terrible awful horrible lovely friendly lonely silly clever smart wise
stupid foolish crazy weird odd rare usual unusual obvious exact main own whole entire rough smooth
tight loose sharp blunt broad flat steep round square straight curly blind deaf dumb alive dead
already ago yesterday today tomorrow tonight soon later now then once twice together alone abroad
indeed instead otherwise anyway somehow mostly nearly hardly barely fairly pretty truly simply
`;

// Zayıf (iki dilde de karşılaşılabilen) sözcükler: daha düşük ağırlık.
const EN_WEAK = `not can art ten pin bat sure dam hat bar bin`;
const TR_WEAK = `al ak ana kim sol mal kar kat ad`;

function toSet(s: string): Set<string> {
  return new Set(s.split(/\s+/).filter(Boolean));
}

export const TR_WORDS = toSet(TR);
export const EN_WORDS = toSet(EN);
export const EN_WEAK_WORDS = toSet(EN_WEAK);
export const TR_WEAK_WORDS = toSet(TR_WEAK);

// Bir sözcük iki listede de varsa (yanlışlıkla) iki listeden de çıkar.
for (const w of [...TR_WORDS]) {
  if (EN_WORDS.has(w)) {
    TR_WORDS.delete(w);
    EN_WORDS.delete(w);
  }
}
for (const w of EN_WEAK_WORDS) EN_WORDS.delete(w);
for (const w of TR_WEAK_WORDS) TR_WORDS.delete(w);

/** İngilizcede kullanılan, içinde Türkçe harf (ç ö ü) geçen sözcükler: harf puanı verilmez. */
export const EN_DIACRITIC_WORDS = new Set(['façade', 'über', 'garçon', 'soupçon', 'provençal', 'curaçao', 'françois', 'göteborg', 'zürich', 'möbius', 'coöperate']);

/** Phrasal verb parçacıkları */
export const PARTICLES = new Set([
  'up', 'off', 'out', 'on', 'in', 'over', 'away', 'down', 'back', 'through', 'around', 'along', 'across',
  'apart', 'aside', 'forward', 'together', 'about', 'into', 'onto', 'upon', 'after', 'by', 'at', 'with', 'for',
]);
