# Uygulama planı — README’ye klavye ipucu ekleme (#163)

## Approach

`README.md` (şu anki son satır: 52), GitHub’da gösterilen proje belgesi ve bu değişikliğin tek hedefidir. #163’teki İngilizce cümleyi dosyanın sonunda düz metin olarak kullan. Bu görev düğmelerin odak davranışını değiştirmez; uygulama koduna, yapılandırmaya ve mevcut testlere dokunma.

## Steps

1. **`README.md` dosyasını değiştir.** Mevcut son satırın hemen altına `Tip: every button can be reached with the Tab key.` cümlesini ekle. Başlık veya boş satır ekleme; mevcut metni ve dosya sonundaki satır sonu karakterini koru.
2. **Bu çalıştırmanın eklediği `docs/plans/issue-163-readme-keyboard-tip.md` dosyasını kaldır.** Planı uygulama için kullandıktan sonra kaldırmayı aynı PR’a normal bir commit ile kaydet. Böylece plan geçmişte kalır, ancak PR’ın `main` ile son farkında yalnızca README değişir. Diğer plan belgelerine dokunma.

## Verification

Uygulama commit’inden sonra, depo kökünde (`/workspace`) çalıştır:

- `git show HEAD:README.md | grep -Fxc 'Tip: every button can be reached with the Tab key.'` başarıyla çalışmalı ve tam olarak `1` yazdırmalı. `git show HEAD:README.md | tail -n 1` aynı cümleyi dosyanın son satırı olarak göstermeli.
- `git diff --name-status origin/main...HEAD` yalnızca `M README.md` göstermeli. `git diff --numstat origin/main...HEAD -- README.md` bir ekleme ve sıfır silme göstermeli; `git status --short` boş olmalı.

Bu kontroller kullanıcıya sunulan metni ve PR kapsamını doğrular. Yeni uygulama veya tarayıcı testi gerekmez.
