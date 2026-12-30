package lab.refunds.mobile;

import android.app.Activity;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class RefundActivity extends Activity {
    private static final String INITIAL = "No refund submitted";
    private static final int AVAILABLE_CENTS = 12000;
    private SharedPreferences state;
    private EditText amount;
    private TextView result;

    @Override
    public void onCreate(Bundle restoredState) {
        super.onCreate(restoredState);
        state = getSharedPreferences("synthetic-refund", MODE_PRIVATE);

        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(32, 32, 32, 32);

        TextView request = new TextView(this);
        request.setText("Request DEMO-09");
        request.setContentDescription("request-id");
        form.addView(request);

        TextView amountLabel = new TextView(this);
        amountLabel.setText("Refund in cents");
        form.addView(amountLabel);
        amount = new EditText(this);
        amount.setContentDescription("amount-cents");
        amount.setSingleLine(true);
        amount.setInputType(InputType.TYPE_CLASS_NUMBER);
        amount.setText(state.getString("amount", ""));
        amount.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {}
            @Override public void afterTextChanged(Editable input) {
                state.edit().putString("amount", input.toString()).commit();
            }
        });
        form.addView(amount);

        Button confirm = new Button(this);
        confirm.setText("Confirm refund");
        confirm.setContentDescription("confirm-refund");
        confirm.setOnClickListener(view -> confirm());
        form.addView(confirm);

        result = new TextView(this);
        result.setContentDescription("result");
        result.setAccessibilityLiveRegion(TextView.ACCESSIBILITY_LIVE_REGION_POLITE);
        result.setText(state.getString("result", INITIAL));
        form.addView(result);

        Button reset = new Button(this);
        reset.setText("Restore initial state");
        reset.setContentDescription("restore-state");
        reset.setOnClickListener(view -> {
            amount.setText("");
            show(INITIAL);
        });
        form.addView(reset);
        setContentView(form);
    }

    private void confirm() {
        final int cents;
        try {
            cents = Integer.parseInt(amount.getText().toString());
        } catch (NumberFormatException error) {
            show("Enter 1 through 12000 cents");
            return;
        }
        if (cents < 1 || cents > AVAILABLE_CENTS) {
            show("Enter 1 through 12000 cents");
            return;
        }
        show("Refund confirmed: " + cents + " cents");
    }

    private void show(String message) {
        state.edit().putString("result", message).commit();
        result.setText(message);
    }
}
