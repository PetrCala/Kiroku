package com.alcohol_tracker.bootsplash;

import android.app.Dialog;
import android.content.Context;
import android.graphics.PixelFormat;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager.LayoutParams;
import androidx.annotation.NonNull;
import com.alcohol_tracker.R;

public class BootSplashDialog extends Dialog {

  public BootSplashDialog(@NonNull Context context, int themeResId) {
    super(context, themeResId);
    setCancelable(false);
    setCanceledOnTouchOutside(false);
  }

  @Override
  public void onBackPressed() {
    // Prevent default behavior
  }

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    final Window window = this.getWindow();

    if (window != null) {
      window.setLayout(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT);

      int backgroundDrawableRes = BootSplashModule.isSamsungOneUI4()
        ? R.drawable.bootsplash_samsung_oneui_4
        : R.drawable.bootsplash;

      window.setBackgroundDrawableResource(backgroundDrawableRes);

      // A window with an opaque background gets an opaque surface. Android neither clears such a
      // surface between frames nor blends it with the window below, so while hide() fades the
      // view out, each frame is painted over whatever its buffer held before, and the splash
      // flickers and then cuts. A translucent surface dissolves onto the app.
      window.setFormat(PixelFormat.TRANSLUCENT);
    }
  }
}
