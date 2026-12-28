Gold Signal Lab — Mobile prototype
=================================

This is a browser-based PWA prototype, not an APK and not a broker-connected trading terminal.

Run:
- Serve this folder from an HTTPS static host (or localhost).
- Open index.html in a modern Android browser.
- Use the browser menu -> Add to Home screen.

Included:
- TradingView hosted chart widget (independent feed).
- Public XAUUSD quote polling from Biquote.
- Client-side M1/M15 candle aggregation from quotes received after app launch.
- Approximate JS implementation of the supplied ATR HEMA and AlgoAlpha direction logic.
- Demo-only trade simulation, local history, CSV export.

Important limitations:
- Biquote is a public indicative MT5-derived feed, not your broker's exact quote.
- M1/M15 candles start building after launch; there is no complete historical warm-up.
- Signal engine must be validated against TradingView/Pine outputs before trusting results.
- The demo assumes 1 gold pip = $0.10 price movement. The P/L conversion is a configurable simulation assumption, not universal broker contract sizing.
- No live order execution, no account login, no real-money functionality.
- TradingView widget data is not connected to the internal signal engine.


رفع مشکل نمودار در Android:
- فایل را داخل HTML Viewer به عنوان روش نهایی اجرا نکنید؛ بعضی WebViewها iframeهای TradingView را با ERR_CACHE_MISS مسدود می‌کنند.
- برای استفاده کامل، پوشه را روی یک هاست HTTPS قرار دهید و لینک را با Chrome باز کنید.
- در نسخه اصلاح‌شده، دکمه «بازکردن نمودار در مرورگر» مستقیماً صفحه XAUUSD را در TradingView باز می‌کند.
