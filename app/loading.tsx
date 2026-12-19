import {BottomNav, StudentAppBar} from '../components/ui';
import {HomeSkeleton} from '../components/student/LoadingSkeletons';

export default function HomeLoading() {
  return (
    <>
      <StudentAppBar />
      <main className="student-main">
        <HomeSkeleton />
      </main>
      <BottomNav />
    </>
  );
}
