# 家計簿

Android で使う家計簿です。記録はこの端末の中だけに保存します。

- 手入力: PayPay、現金、楽天カード
- 通知: PayPay と楽天カードの支払い通知を下書きにする
- CSV: PayPay の取引履歴を取り込む。確定した記録を書き出す

楽天カードの通知は、使った直後は金額だけで店名が入りません。500円未満、公共料金の一部、海外利用は通知が来ません。その分は手入力します。

## ブラウザで確認する

```bash
npm install
npm test
npm run dev
```

## Android に入れる

Android Studio か、Android SDK の入った環境で debug APK を作ります。

```bash
npm install
npm run cap:sync
cd android
./gradlew assembleDebug
```

APK は `android/app/build/outputs/apk/debug/app-debug.apk` です。

```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

初回起動で「設定を開く」を押し、一覧の「家計簿」の通知へのアクセスをオンにします。許可しなくても、手入力と CSV は使えます。

PayPay は、アプリの通知設定で「重要なお知らせ」の「支払いと入出金に関する取引」をオンにします。楽天カードは、「メニュー」→「アプリの設定」→「通知」→「カードのご利用」をオンにします。

通知がしばらく来なくなったときは、Android のバッテリー設定で家計簿を制限しないようにします。
