// Exact optimal action table + nonnegative long-double forward propagation.
// Model A, initial ordinary=180, remote=5. Build: g++ -O3 -std=c++17 distribution.cpp -o distribution.exe
#include <array>
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>
using Real=long double;
constexpr int M=185,R=5,X=16,C=32,BONUS=14;
constexpr int MAX_ROLL=2*M, MAX_B=2*MAX_ROLL, MAX_D=7*MAX_ROLL;
constexpr size_t POLICY_SIZE=(M+1)*(R+1)*X*C;
constexpr Real SIXTH=1.0L/6, THIRTYFIRST=1.0L/31, REFRESH=1.0L/180;
using Prob=std::vector<Real>;
std::vector<unsigned char> policy(POLICY_SIZE);
bool wheel(int x) { return x%8==3; }
size_t polidx(int m,int r,int x,int d) { return (((size_t)m*(R+1)+r)*X+x)*C+d; }
void check(bool cond,const char* msg){if(!cond) throw std::runtime_error(msg);}
struct Sum {
 Real v=0,e=0;
 void add(Real x){Real y=x-e,t=v+y;e=(t-v)-y;v=t;}
};
struct Stats {
 Real mass=0,mean=0,m2=0,sd=0,minpositive=0;
 int first=-1,last=-1,count=0;
};
Stats stats(const Prob& v, Real denom=1) {
 Stats s; Sum mass,mean,m2;
 for(size_t i=0;i<v.size();++i){
   const Real p=v[i], x=i/denom;
   check(p>=0 && std::isfinite(p),"invalid probability");
   if(p==0)continue;
   if(s.first<0)s.first=int(i);
   s.last=int(i); ++s.count;
   if(s.minpositive==0||p<s.minpositive)s.minpositive=p;
   mass.add(p); mean.add(p*x); m2.add(p*x*x);
 }
 s.mass=mass.v;s.mean=mean.v;s.m2=m2.v;s.sd=std::sqrt(std::max(Real(0),s.m2-s.mean*s.mean));
 return s;
}
std::string number(Real x){
 std::ostringstream o; o<<std::scientific<<std::setprecision(18)<<x;return o.str();
}
std::string statjson(const Stats& s){
 std::ostringstream o;
 o<<"{\"mass\":\""<<number(s.mass)<<"\",\"mean\":\""<<number(s.mean)<<"\",\"second_moment\":\""<<number(s.m2)<<"\",\"sd\":\""<<number(s.sd)<<"\",\"min_positive\":\""<<number(s.minpositive)<<"\",\"first\":"<<s.first<<",\"last\":"<<s.last<<",\"positive_count\":"<<s.count<<"}";
 return o.str();
}
void verify_stats(const Stats& a,Real mean,Real m2,const char* name){
 const Real tol=3e-12L;
 if(std::abs(a.mass-1)>tol||std::abs(a.mean-mean)>tol||std::abs(a.m2-m2)>tol){
   std::cerr<<name<<" failed: "<<statjson(a)<<'\n';throw std::runtime_error("moment audit failed");
 }
}

// Separate marginal distributions: TrackB=true counts B; TrackB=false counts actual steps D.
// State x is stored only for B; for D the identity x=D mod 16 is used.
template<bool TrackB> struct Forward {
 static constexpr int K=TrackB?MAX_B:MAX_D;
 static constexpr size_t Size=TrackB?size_t(X)*(K+1)*C:size_t(K+1)*C;
 std::array<Prob,R+1> cur,next;
 std::array<Prob,2> land;
 Forward(){
   for(int r=0;r<=R;++r){cur[r].assign(Size,0);next[r].assign(Size,0);}
   for(auto& l:land)l.assign(Size,0);
 }
 static size_t rowidx(int x,int c){
   assert(c>=0&&c<=K);
   if constexpr(TrackB)return (size_t(x)*(K+1)+c)*C;
   else {assert((c%X)==x);return size_t(c)*C;}
 }
 static int cap(int m){
   // At least 3 moves separate two reward events: each moves at most 7
   // actual cells, and reward squares are 16 apart.
   // If q=M-m dice were net consumed, t<=floor((3q+2)/2).
   const int moves=(3*(M-m)+2)/2;
   return std::min(K,(TrackB?2:7)*moves);
 }
 template<class F> void forrows(int upper,F f){
   for(int x=0;x<X;++x){
      const int step=TrackB?1:X,start=TrackB?0:x;
      for(int c=start;c<=upper;c+=step) f(x,c);
   }
 }
 void emit_nocollect(Prob& dst,int x,int c,const Real* p){
    Real* q=&dst[rowidx(x,c)];
    for(int d=1;d<C;++d) q[d]+=p[d];
 }
 void settle_after_collection(Prob& dst,int x,int c,const Real* p){
   if(!wheel(x)){emit_nocollect(dst,x,c,p);return;}
   // Wheel: no effect 4/6, refresh 1/6 (exclude current & old chest),
   // advance 1/6. Prefix/suffix avoids subtractive cancellation in tails.
   Real right[C+1]{};
   for(int d=C-1;d>=1;--d)right[d]=right[d+1]+p[d];
   Real left=0;
   Real* q=&dst[rowidx(x,c)];
   for(int d=1;d<C;++d){
      q[d]+=p[d]*(4*SIXTH)+(left+right[d+1])*REFRESH;
      left+=p[d];
   }
   const int x1=(x+1)%X,c1=c+(TrackB?0:1);
   Real* a=&dst[rowidx(x1,c1)];
   for(int d=2;d<C;++d)a[d-1]+=p[d]*SIXTH;
   if(p[1]>0){ // wheel extra step hits the chest: one more collect + 31-cell draw.
      Real* b=&dst[rowidx(x1,c1+(TrackB?1:0))];
      const Real each=p[1]*SIXTH*THIRTYFIRST;
      for(int d=1;d<C;++d)b[d]+=each;
   }
 }
 void settle(Prob& landbuf,int m,int rdest,int upper){
   forrows(upper,[&](int x,int c){
      Real* p=&landbuf[rowidx(x,c)];
      bool any=false;
      for(int d=0;d<C;++d)if(p[d]>0){any=true;break;}
      if(!any)return;
      Prob& dst=(x==BONUS)?cur[rdest]:next[rdest];
      if constexpr(TrackB){
        settle_after_collection(dst,x,c,p);
        if(p[0]>0){
          Real uniform[C]{};
          std::fill(uniform+1,uniform+C,p[0]*THIRTYFIRST);
          settle_after_collection(dst,x,c+1,uniform);
        }
      }else{
        if(p[0]>0){const Real each=p[0]*THIRTYFIRST;for(int d=1;d<C;++d)p[d]+=each;}
        settle_after_collection(dst,x,c,p);
      }
      std::fill(p,p+C,0);
   });
 }
 void phase(int m,int r,bool isbonus){
   const int n=m-r, upper=cap(m);
   forrows(upper,[&](int x,int c){
      if((x==BONUS)!=isbonus)return;
      Real* src=&cur[r][rowidx(x,c)];
      Real* targets[7][2];
      for(int k=1;k<=6;++k){
         int y=(x+k)%X,t=c+(TrackB?0:k);
         targets[k][0]=&land[0][rowidx(y,t)];
         targets[k][1]=&land[1][rowidx(y,t)];
      }
      for(int d=1;d<C;++d){
         const Real p=src[d];
         if(p==0)continue;
         const int action=policy[polidx(m,r,x,d)];
         check(0<=action&&action<=6,"policy invalid for reachable state");
         if(action==0){
            check(n>0,"ordinary action without dice");
            const Real v=p*SIXTH;
            for(int k=1;k<=6;++k) targets[k][0][(d-k+C)%C]+=v;
         } else {
            check(r>0,"remote action without dice");
            targets[action][1][(d-action+C)%C]+=p;
         }
         src[d]=0;
      }
   });
   // Normal consumes one normal; remote consumes one remote.
   // If the landing is BONUS, exactly one normal is given back, so m does not drop.
   // The additional wheel step never lands on a fixed reward square (5,13,21,29).
   const int landingUpper=std::min(K,upper+(TrackB?0:6));
   if(n)settle(land[0],m,r,landingUpper);
   if(r)settle(land[1],m,r-1,landingUpper);
 }
 Prob run(){
   for(int d=1;d<C;++d)cur[R][rowidx(0,0)+d]=THIRTYFIRST;
   for(int m=M;m>0;--m){
      for(int r=std::min(R,m);r>=0;--r){
         // Same-m edges: nonbonus -> bonus, remote r -> r-1.
         phase(m,r,false);
         phase(m,r,true);
      }
      // All reachable current probabilities have been processed and zeroed.
      // Scan full state buffers at boundaries to catch any unexpected counter cap violation.
      for(auto& a:cur)for(Real v:a)check(v==0,"unprocessed current mass");
      for(auto& a:land)for(Real v:a)check(v==0,"unprocessed landing mass");
      cur.swap(next);
      if(m%20==0||m==1)std::cout<<(TrackB?"B":"D")<<" remaining total m="<<m-1<<std::endl;
   }
   Prob out(K+1,0);
   forrows(K,[&](int x,int c){
      const Real* p=&cur[0][rowidx(x,c)];
      for(int d=1;d<C;++d)out[c]+=p[d];
   });
   for(int r=1;r<=R;++r)for(Real v:cur[r])check(v==0,"invalid terminal remote dice");
   return out;
 }
};

Prob points(const Prob& b){
 // Conditional score polynomial (5/7 + z/7 + z^5/7)^B, nonnegative convolution.
 const int bmax=stats(b).last;
 Prob result(5*bmax+1,0),poly(1,1);
 for(int k=0;k<=bmax;++k){
    for(size_t j=0;j<poly.size();++j)result[j]+=b[k]*poly[j];
    if(k==bmax)break;
    Prob q(poly.size()+5,0);
    for(size_t j=0;j<poly.size();++j){
       Real u=poly[j]/7;
       q[j]+=5*u; q[j+1]+=u; q[j+5]+=u;
    }
    poly.swap(q);
 }
 return result;
}
void writecsv(const Prob& v,const char* file,const char* var,bool laps=false){
 std::ofstream o(file);check(bool(o),"failed creating CSV");
 o<<var<<(laps?",laps":"")<<",probability\n";
 const auto s=stats(v);
 for(int i=0;i<=s.last;++i){
   o<<i; if(laps)o<<','<<std::fixed<<std::setprecision(5)<<Real(i)/32;
   o<<','<<(v[i]==0?"0":number(v[i]))<<'\n';
 }
}
int main(){
 try{
   // Long-double exponent range must protect every positive path from underflow.
   std::cout<<"long double mantissa bits="<<std::numeric_limits<Real>::digits
     <<"; min decimal exponent="<<std::numeric_limits<Real>::min_exponent10<<std::endl;
   check(std::numeric_limits<Real>::digits>=64 && std::numeric_limits<Real>::min_exponent10<=-3000,
         "Requires extended-precision long double (e.g. GCC x86/x64).");
   std::ifstream p("policy.bin",std::ios::binary);
   check(bool(p),"policy.bin missing; run node exact_policy.js");
   p.read(reinterpret_cast<char*>(policy.data()),policy.size());
   check(size_t(p.gcount())==policy.size() && p.peek()==EOF,"policy file size mismatch");
   Prob b;
   { Forward<true> f; b=f.run(); }
   const auto bs=stats(b);
   verify_stats(bs,11.968106369474552L,149.776981047211863L,"B");
   writecsv(b,"chest_distribution.csv","chests");
   std::cout<<"B "<<statjson(bs)<<std::endl;
   Prob score=points(b);
   const auto ss=stats(score);
   const Real expect=(6.0L/7)*bs.mean;
   const Real var=(146.0L/49)*bs.mean+(36.0L/49)*(bs.m2-bs.mean*bs.mean);
   verify_stats(ss,expect,var+expect*expect,"score");
   writecsv(score,"points_distribution.csv","points");
   std::cout<<"points "<<statjson(ss)<<std::endl;
   Prob d;
   { Forward<false> f; d=f.run(); }
   const auto ds=stats(d,32);
   verify_stats(ds,21.362639150934286L,457.032664872707574L,"laps");
   writecsv(d,"laps_distribution.csv","distance_cells",true);
   std::cout<<"laps "<<statjson(ds)<<std::endl;
   std::ofstream result("distribution_summary.json");
   result<<"{\n  \"chests\":"<<statjson(bs)<<",\n  \"points\":"<<statjson(ss)
      <<",\n  \"laps\":"<<statjson(ds)<<",\n  \"precision_bits\":"<<std::numeric_limits<Real>::digits
      <<",\n  \"min_exponent10\":"<<std::numeric_limits<Real>::min_exponent10<<",\n  \"audit\":\"PASS\"\n}\n";
   std::cout<<"All normalization and exact-moment audits PASS."<<std::endl;
 }catch(const std::exception& e){std::cerr<<e.what()<<std::endl;return 1;}
}

