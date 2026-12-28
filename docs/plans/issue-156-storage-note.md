# Uygulama planı: Kavanoz depolama notu (#156)

## Approach

Not, yeni bir davranış tanımlamaz; kavanozların zaten nerede saklandığını belgeler. Kaynak `lib/storage.ts` dosyasıdır: `saveJarStorage` (127–129. satırlar) kavanoz verisini tarayıcının `localStorage` alanına yazar, `loadJarStorage` (46–64. satırlar) aynı yerden okur. İstenen İngilizce cümleyi bağımsız bir Markdown dosyasına ekle. Depolama biçimi ve uygulama davranışı değişmeyecek.

## Steps

1. **Yeni `docs/storage.md` dosyasını oluştur.** Dosyaya yalnızca `Jars are stored in the browser's localStorage.` cümlesini ve satır sonunu yaz. Başlık veya boş satır ekleme.
2. **`docs/plans/issue-156-storage-note.md` dosyasını uygulama commit'inde sil.** #155'teki yöntemi izle: plan commit'i geçmişte kalsın, ancak nihai PR farkında yalnızca istenen belge görünsün.

## Verification

Uygulama commit'inden sonra depo kökünde:

- `printf '%s\n' "Jars are stored in the browser's localStorage." | cmp - docs/storage.md` komutunun çıktı vermeden başarıyla tamamlandığını doğrula. Bu kontrol cümlenin birebir eşleştiğini ve dosyada başka satır olmadığını gösterir.
- `git diff --name-status origin/epic/157-small-documentation-notes-epic-trial...HEAD` çıktısında yalnızca `A docs/storage.md` kaydını bekle. README ve #155'teki sözlük notu dahil diğer dosyalar değişmemeli.
- Mevcut kavanoz oluşturma testi (`app/jars/new/__tests__/page.test.tsx:49–76`) tarayıcı depolamasına yazmayı zaten kapsar. Kabul ölçütünü doğrudan dosya karşılaştırması doğrular; uygulama testlerini değiştirme.
