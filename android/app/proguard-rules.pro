# Minimal ProGuard rules for AI GDT Companion (com.aigdt.companion)
# Keeps entry points, data models, and networking/ML Kit reflection targets intact.

-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Preserve AI GDT data models used by Gson serialization
-keep class com.aigdt.companion.model.** { *; }

# Preserve OkHttp & Gson runtime reflection compatibility
-dontwarn okhttp3.**
-dontwarn okio.**
-keepclassmembers,allowobfuscation class * {
    @com.google.gson.annotations.SerializedName <fields>;
}

# Preserve ML Kit Text Recognition options and pipeline classes
-dontwarn com.google.mlkit.**
-keep class com.google.mlkit.** { *; }
