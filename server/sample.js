// Örnek (sentetik) alıcı listesi. Adresler example.com / example.org gibi
// gerçek kişiye gitmeyen ayrılmış alan adlarındadır.
const PEOPLE = [
  ['Elif', 'Yıldırım', 'Karaca Mobilya', 'Bursa'],
  ['Mert', 'Aydoğan', 'Aydoğan Lojistik', 'İzmir'],
  ['Zeynep', 'Çelik', 'Defne Kozmetik', 'İstanbul'],
  ['Burak', 'Şahin', 'Şahin Yapı', 'Ankara'],
  ['Selin', 'Öztürk', 'Mavi Kırtasiye', 'Eskişehir'],
  ['Emre', 'Kılıç', 'Kılıç Otomotiv', 'Kocaeli'],
  ['Ayşe', 'Güneş', 'Güneş Tekstil', 'Denizli'],
  ['Can', 'Arslan', 'Arslan Gıda', 'Konya'],
];

export function sampleRows() {
  const rows = PEOPLE.map(([ad, soyad, firma, sehir], i) => ({
    Ad: ad,
    Soyad: soyad,
    'E-posta': `${ad}.${soyad}`
      .toLocaleLowerCase('tr-TR')
      .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
      + (i % 2 ? '@example.org' : '@example.com'),
    Firma: firma,
    'Şehir': sehir,
  }));
  // Kontrollerin görünmesi için bir mükerrer ve bir hatalı satır
  rows.push({ ...rows[2] });
  rows.push({ Ad: 'Deniz', Soyad: 'Ak', 'E-posta': 'deniz.ak@', Firma: 'Ak Danışmanlık', 'Şehir': 'Antalya' });
  return rows;
}
