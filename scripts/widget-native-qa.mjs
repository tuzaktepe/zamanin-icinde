import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {buildDailySnapshot} from '../app/daily-snapshot.ts';
import {calculateCurrentSkySnapshot} from '../app/current-sky.ts';
import {calculatePlanetarySnapshot} from '../app/planetarium/astronomy-position-service.ts';
import {createWidgetSnapshot} from '../app/widget-snapshot.ts';
const root='outputs/widget-qa',src=`${root}/src`;await mkdir(src,{recursive:true});
const now=new Date(2026,9,21,11,56),sky=calculateCurrentSkySnapshot(now);
const snapshot=createWidgetSnapshot(buildDailySnapshot({now,currentSky:sky.snapshot,astro:{sky:sky.astroSky,moon:sky.astroMoon,events:[],calculatedAt:now},planetary:calculatePlanetarySnapshot(now),timeRecords:[{id:'t',title:'Örnek zaman',date:'2026-10-22',time:'00:10'}],birthdays:[{id:'g',name:'Test Kişisi',day:22,month:10}]}));
await writeFile(`${root}/snapshot.json`,JSON.stringify(snapshot,null,2));
const renderer=await readFile('android/app/src/main/java/com/tuzaktepe/zamaninicinde/TodayWidgetRenderer.java','utf8');
const ids=[...new Set([...renderer.matchAll(/R\.id\.(\w+)/g)].map(m=>m[1]))];
const files={
 'android/content/res/Resources.java':'package android.content.res; public class Resources { public float density=1; public Resources getDisplayMetrics(){return this;} public float getDimension(int size){return size;} }',
 'android/appwidget/AppWidgetManager.java':'package android.appwidget; public class AppWidgetManager {public static final String OPTION_APPWIDGET_MIN_WIDTH="w",OPTION_APPWIDGET_MIN_HEIGHT="h";}',
 'android/os/Bundle.java':'package android.os; public class Bundle extends java.util.HashMap<String,Integer> { public int getInt(String k,int d){return getOrDefault(k,d);} }',
 'android/util/TypedValue.java':'package android.util; public class TypedValue {public static final int COMPLEX_UNIT_PX=0;}',
 'android/graphics/Paint.java':'package android.graphics; public class Paint {float px; public void setTextSize(float v){px=v;} public void setFakeBoldText(boolean b){} public float measureText(String s){return px*s.length()*0.6f;} }',
 'com/tuzaktepe/zamaninicinde/WidgetCalendar.java':await readFile('android/app/src/main/java/com/tuzaktepe/zamaninicinde/WidgetCalendar.java','utf8'),
 'android/content/Context.java':`package android.content; public class Context { public static final int MODE_PRIVATE=0; public android.content.res.Resources getResources(){return new android.content.res.Resources();} public final String raw; public Context(String raw){this.raw=raw;} public String getPackageName(){return "com.tuzaktepe.zamaninicinde";} public Store getSharedPreferences(String name,int mode){return new Store(raw);} public static class Store { String raw; Store(String raw){this.raw=raw;} public String getString(String key,String fallback){return raw;} } }`,
 'android/content/Intent.java':`package android.content; public class Intent { public static final int FLAG_ACTIVITY_CLEAR_TOP=1,FLAG_ACTIVITY_SINGLE_TOP=2; public String action; public Intent(Context c,Class<?> type){} public void setAction(String action){this.action=action;} public void addFlags(int flags){} }`,
 'android/app/PendingIntent.java':`package android.app; import android.content.*; public class PendingIntent { public static final int FLAG_UPDATE_CURRENT=1,FLAG_IMMUTABLE=2; public String action; public static PendingIntent getActivity(Context c,int code,Intent intent,int flags){PendingIntent p=new PendingIntent();p.action=intent.action;return p;} }`,
 'android/widget/RemoteViews.java':`package android.widget; import java.util.*; import android.app.PendingIntent; public class RemoteViews { public Map<Integer,String> text=new HashMap<>(),actions=new HashMap<>(); public Map<Integer,Float> sizes=new HashMap<>(); public void setTextViewTextSize(int id,int unit,float v){sizes.put(id,v);} public void setInt(int id,String m,int v){} public RemoteViews(String pkg,int layout){} public void setTextViewText(int id,CharSequence value){text.put(id,value.toString());} public void setOnClickPendingIntent(int id,PendingIntent action){actions.put(id,action.action);} }`,
 'com/tuzaktepe/zamaninicinde/MainActivity.java':`package com.tuzaktepe.zamaninicinde; public class MainActivity {}`,
 'com/tuzaktepe/zamaninicinde/TodayWidgetPlugin.java':`package com.tuzaktepe.zamaninicinde; public class TodayWidgetPlugin { public static final String PREFERENCES="today_widget",SNAPSHOT_KEY="snapshot",OPEN_TODAY_ACTION="com.tuzaktepe.zamaninicinde.OPEN_TODAY",OPEN_CURRENT_SKY_ACTION="com.tuzaktepe.zamaninicinde.OPEN_CURRENT_SKY"; }`,
 'com/tuzaktepe/zamaninicinde/R.java':`package com.tuzaktepe.zamaninicinde; public class R { public static class dimen { public static final int widget_small_heading_text=14,widget_small_primary_text=26,widget_small_title_text=17,widget_small_sky_primary_text=17,widget_small_sky_secondary_text=16,widget_medium_date_text=15,widget_medium_primary_text=19,widget_medium_secondary_text=17,widget_medium_sky_text=18; } public static class layout { public static final int widget_today_small=1,widget_today_medium=2; } public static class id { ${ids.map((id,i)=>`public static final int ${id}=${i+1};`).join(' ')} } }`,
 'com/tuzaktepe/zamaninicinde/TodayWidgetRenderer.java':renderer,
 'com/tuzaktepe/zamaninicinde/WidgetRendererQa.java':`package com.tuzaktepe.zamaninicinde;
 import android.content.Context; import android.widget.RemoteViews; import java.nio.file.*; import java.nio.charset.StandardCharsets; import org.json.JSONObject;
 public class WidgetRendererQa {
  static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
  public static void main(String[] args)throws Exception{
   Context context=new Context(Files.readString(Path.of(args[0]),StandardCharsets.UTF_8));
   JSONObject dto=new JSONObject(context.raw);
   long now=dto.getLong("generatedAtMs"); java.util.TimeZone zone=java.util.TimeZone.getTimeZone(dto.getString("zone"));
   WidgetCalendar clock=new WidgetCalendar(now,zone); android.os.Bundle options=new android.os.Bundle();
   RemoteViews medium=TodayWidgetRenderer.render(context,false,options,clock),small=TodayWidgetRenderer.render(context,true,options,clock);
   check(medium.text.get(R.id.widget_birthday_line).equals("✦  Test Kişisi · Yarın"),"native birthday tomorrow");
   check(medium.text.get(R.id.widget_time_line).equals("⌛  Yarın · Örnek zaman"),"native primary tomorrow");
   check(small.text.get(R.id.widget_nearest_days).equals("Yarın"),"small tomorrow");
   check(medium.actions.get(R.id.widget_current_sky).equals(TodayWidgetPlugin.OPEN_CURRENT_SKY_ACTION),"sky action preserved");
   check(medium.actions.get(R.id.widget_root).equals(TodayWidgetPlugin.OPEN_TODAY_ACTION),"today action preserved");
   for(int[] size:new int[][]{{140,160,1},{200,210,1},{250,180,0},{320,220,0}}){
    options.put("w",size[0]);options.put("h",size[1]);boolean tiny=size[2]==1;
    RemoteViews v=TodayWidgetRenderer.render(context,tiny,options,clock);
    check(v.sizes.size()==6 && v.sizes.values().stream().allMatch(px->px>0),"six visible rows");
    check(v.text.containsKey(R.id.widget_sky_ascendant),"ascendant row");
    check(v.sizes.values().stream().mapToDouble(px->px*1.25).sum()+(tiny?32:48)<=size[1]+0.01,"vertical budget");
   }
   RemoteViews tomorrow=TodayWidgetRenderer.render(context,false,options,new WidgetCalendar(clock.nextMidnight(),zone));
   check(tomorrow.text.get(R.id.widget_birthday_line).contains("Bugün"),"rollover");
   RemoteViews stale=TodayWidgetRenderer.render(new Context(context.raw),false,options,new WidgetCalendar(now+8*86400000L,zone));
   check(!stale.text.toString().contains("Bugün")&&!stale.text.toString().contains("Yarın")&&!stale.text.toString().contains("°"),"stale app closed");
   for(String old:new String[]{"broken",dto.put("version",3).toString()}){
    RemoteViews legacy=TodayWidgetRenderer.render(new Context(old),false,options,clock);
    check(!legacy.text.toString().contains("Yarın") && !legacy.text.toString().contains("°"),"reject legacy");
   }
   JSONObject output=new JSONObject();output.put("passed",true);output.put("scope","Real renderer on JVM; Android framework calls captured by test doubles, not physical launcher");output.put("mediumBirthday",medium.text.get(R.id.widget_birthday_line));output.put("mediumPrimary",medium.text.get(R.id.widget_time_line));output.put("smallDays",small.text.get(R.id.widget_nearest_days));output.put("assertions",21);
   Files.writeString(Path.of(args[1]),output.toString(2),StandardCharsets.UTF_8);System.out.println(output.toString());
  }
 }`,
};
for(const [path,content] of Object.entries(files)){await mkdir(`${src}/${path.slice(0,path.lastIndexOf('/'))}`,{recursive:true});await writeFile(`${src}/${path}`,content);}
console.log(`Prepared real renderer + ${Object.keys(files).length-1} JVM test adapters`);
