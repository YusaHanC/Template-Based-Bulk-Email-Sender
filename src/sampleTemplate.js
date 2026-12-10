// Örnek şablon. Mail istemcileri için tablo düzeni ve satır içi stil kullanır.
// {{Ad}}, {{Firma}} gibi değişkenler Excel sütunlarından doldurulur.
export const SAMPLE_SUBJECT = '{{Ad}}, {{Firma}} için yeni fiyat listemiz hazır';

export const SAMPLE_HTML = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Yeni fiyat listesi</title>
</head>
<body style="margin:0;padding:0;background:#eef1f6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f6;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:10px;">
          <tr>
            <td style="padding:32px 36px 8px;font-family:Arial,Helvetica,sans-serif;color:#1d2340;">
              <p style="margin:0 0 20px;font-size:13px;color:#5a6280;">Firma Adınız</p>
              <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;">Merhaba {{Ad}},</h1>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">
                {{Firma}} için hazırladığımız güncel fiyat listesini ekte bulabilirsin.
                {{Şehir}} bölgesine teslimatlarda kargo bu ay boyunca ücretsiz.
              </p>
              <p style="margin:0 0 28px;font-size:15px;line-height:1.6;">
                Sorun olursa bu maili yanıtlaman yeterli; ekibimiz aynı gün dönüş yapar.
              </p>
              <a href="https://example.com" style="display:inline-block;background:#2b3a8f;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:12px 22px;border-radius:6px;">Fiyat listesini incele</a>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 36px 32px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#6b7290;">
              Bu maili {{E-posta}} adresine, {{Firma}} ile çalıştığımız için gönderdik.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
